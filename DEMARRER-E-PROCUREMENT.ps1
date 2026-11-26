# Demarrage e-Procurement avec Cloudflare Quick Tunnel (URL temporaire).
$ErrorActionPreference = 'Stop'

$Project = 'D:\0-e-Procurement'
$Frontend = Join-Path $Project 'frontend'
$Backend = Join-Path $Project 'backend'
$JavaHome = 'C:\Program Files\Microsoft\jdk-21.0.10.7-hotspot'
$Cloudflared = Join-Path $env:LOCALAPPDATA 'Cloudflare\cloudflared.exe'
$MavenRepo = Join-Path $env:USERPROFILE '.m2\repository'
$LogDir = Join-Path $Project 'logs'
$RunId = Get-Date -Format 'yyyyMMdd-HHmmss'
$StdoutLog = Join-Path $LogDir "cloudflared-$RunId-out.log"
$StderrLog = Join-Path $LogDir "cloudflared-$RunId-error.log"

function Test-HttpReady {
    param([string]$Uri)
    try {
        $response = Invoke-WebRequest -Uri $Uri -UseBasicParsing -TimeoutSec 3
        return $response.StatusCode -ge 200 -and $response.StatusCode -lt 400
    } catch {
        return $false
    }
}

function Wait-ForHttp {
    param(
        [string]$Uri,
        [int]$Attempts,
        [string]$ServiceName,
        [System.Diagnostics.Process]$Process
    )
    for ($attempt = 0; $attempt -lt $Attempts; $attempt++) {
        if (Test-HttpReady $Uri) { return $true }
        if ($Process -and $Process.HasExited) {
            throw "$ServiceName s'est arrete avant de devenir disponible."
        }
        Start-Sleep -Seconds 2
    }
    throw "$ServiceName ne repond pas sur $Uri. Consulte les journaux et verifie sa configuration."
}

Write-Host "`n=== Demarrage e-Procurement ===" -ForegroundColor Cyan

foreach ($path in @($Frontend, $Backend, $JavaHome, $Cloudflared)) {
    if (!(Test-Path -LiteralPath $path)) { throw "Chemin requis introuvable : $path" }
}

$env:JAVA_HOME = $JavaHome
$env:Path = "$JavaHome\bin;$env:Path"
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

# La base reste geree par le service PostgreSQL existant ; ce script ne la modifie pas.
Write-Host '[1/4] Verification de PostgreSQL sur le port configure (5435)...'
$postgresReady = $false
for ($attempt = 0; $attempt -lt 15; $attempt++) {
    if (Test-NetConnection 127.0.0.1 -Port 5435 -InformationLevel Quiet -WarningAction SilentlyContinue) {
        $postgresReady = $true
        break
    }
    Start-Sleep -Seconds 2
}
if (!$postgresReady) {
    $postgres = Get-Service -Name 'postgresql-x64-*' -ErrorAction SilentlyContinue |
        Where-Object Status -eq 'Running' | Select-Object -First 1
    if ($postgres) {
        throw "PostgreSQL ($($postgres.Name)) fonctionne, mais le port 5435 ne repond pas. Verifie DB_URL dans backend/.env. Aucune donnee n'a ete modifiee."
    }
    throw 'PostgreSQL ne repond pas sur le port 5435. Demarre le service PostgreSQL configure puis relance ce script.'
}
Write-Host 'PostgreSQL repond sur le port 5435.' -ForegroundColor Green

Write-Host '[2/4] Compilation du frontend...'
Push-Location $Frontend
try {
    & npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw "La compilation Vite a echoue (code $LASTEXITCODE)." }
} finally {
    Pop-Location
}

$frontendUrl = 'http://127.0.0.1:4173/'
if (!(Test-HttpReady $frontendUrl)) {
    Write-Host 'Demarrage de Vite Preview sur 127.0.0.1:4173...'
    $frontendProcess = Start-Process -FilePath 'powershell.exe' -WorkingDirectory $Frontend -PassThru -WindowStyle Hidden -ArgumentList @(
        '-NoProfile', '-Command', 'npm run preview'
    )
    Wait-ForHttp -Uri $frontendUrl -Attempts 30 -ServiceName 'Vite Preview' -Process $frontendProcess | Out-Null
} else {
    Write-Host 'Vite Preview repond deja sur le port 4173.' -ForegroundColor Green
}

Write-Host '[3/4] Demarrage du Quick Tunnel Cloudflare...'
$tunnel = Start-Process -FilePath $Cloudflared `
    -ArgumentList @('tunnel', '--url', 'http://127.0.0.1:4173') `
    -PassThru -WindowStyle Hidden `
    -RedirectStandardOutput $StdoutLog `
    -RedirectStandardError $StderrLog

$publicUrl = $null
for ($attempt = 0; $attempt -lt 60; $attempt++) {
    if ($tunnel.HasExited) { break }
    $logText = ''
    foreach ($log in @($StdoutLog, $StderrLog)) {
        if (Test-Path -LiteralPath $log) {
            $logText += Get-Content -LiteralPath $log -Raw -ErrorAction SilentlyContinue
        }
    }
    $match = [regex]::Match($logText, 'https://[a-z0-9-]+\.trycloudflare\.com')
    if ($match.Success) { $publicUrl = $match.Value; break }
    Start-Sleep -Seconds 2
}
if (!$publicUrl) {
    throw "Cloudflare n'a pas fourni d'URL Quick Tunnel. Journaux : $StderrLog"
}
Write-Host "URL temporaire : $publicUrl" -ForegroundColor Green

# Les origines restent precises ; /ws est autentifie au niveau STOMP par JWT.
$corsAllowedOrigins = @('http://127.0.0.1:4173', 'http://localhost:4173', $publicUrl) -join ','
$backendScript = Join-Path $LogDir "demarrer-backend-$RunId.ps1"
$backendScriptContent = @"
`$env:JAVA_HOME = '$JavaHome'
`$env:Path = "`$env:JAVA_HOME\bin;`$env:Path"
`$env:APP_FRONTEND_URL = '$publicUrl'
`$env:APP_CORS_ALLOWED_ORIGINS = '$corsAllowedOrigins'
Set-Location '$Backend'
& '.\mvnw.cmd' '-Dmaven.repo.local=$MavenRepo' 'spring-boot:run'
if (`$LASTEXITCODE -ne 0) { exit `$LASTEXITCODE }
"@
Set-Content -LiteralPath $backendScript -Value $backendScriptContent -Encoding UTF8

Write-Host '[4/4] Demarrage de Spring Boot et verification de son etat...'
$backendProcess = Start-Process -FilePath 'powershell.exe' -WorkingDirectory $Backend -PassThru -ArgumentList @(
    '-NoProfile', '-NoExit', '-ExecutionPolicy', 'Bypass', '-File', $backendScript
)
try {
    Wait-ForHttp -Uri 'http://127.0.0.1:8080/actuator/health/readiness' -Attempts 90 -ServiceName 'Spring Boot (readiness + base de donnees)' -Process $backendProcess | Out-Null
} catch {
    if (!$tunnel.HasExited) { Stop-Process -Id $tunnel.Id -Force -ErrorAction SilentlyContinue }
    throw
}

Write-Host "`n=== Application prete ===" -ForegroundColor Green
Write-Host "Adresse publique temporaire : $publicUrl"
Write-Host 'Gardez cette fenetre ouverte. Frontend, backend, PostgreSQL et tunnel doivent rester actifs.'
Write-Host 'Le prochain Quick Tunnel aura une nouvelle URL.'
Write-Host "Journaux Cloudflare : $StderrLog"

while (!$tunnel.HasExited) { Start-Sleep -Seconds 3 }
Write-Host "Le processus Cloudflare s'est arrete ; l'acces externe n'est plus disponible." -ForegroundColor Yellow
