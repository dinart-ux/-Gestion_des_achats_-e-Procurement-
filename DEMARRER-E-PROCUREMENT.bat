@echo off
title Demarrer e-Procurement
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0DEMARRER-E-PROCUREMENT.ps1"
if errorlevel 1 (
  echo.
  echo Le demarrage a rencontre une erreur.
  pause
)
