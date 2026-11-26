package com.example.backend.Service;

import com.example.backend.DTO.UtilisateurRequest;
import com.example.backend.DTO.UtilisateurResponse;
import com.example.backend.DTO.UtilisateurUpdateRequest;
import com.example.backend.DTO.ManagerOption;
import com.example.backend.DTO.SuppressionDefinitiveEligibilityResponse;
import com.example.backend.Models.Utilisateur;
import com.example.backend.Repository.UtilisateurRepository;
import com.example.backend.Repository.RoleRepository;
import com.example.backend.Repository.ManagerRepository;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

@Service
public class UtilisateurService {

        private static final String FOREIGN_KEY_DEPENDENCIES_QUERY = """
                SELECT child_ns.nspname AS schema_name,
                       child.relname AS table_name,
                       string_agg(child_column.attname, chr(31) ORDER BY key_columns.ord) AS child_columns,
                       string_agg(parent_column.attname, chr(31) ORDER BY key_columns.ord) AS parent_columns
                FROM pg_constraint fk
                JOIN pg_class parent ON parent.oid = fk.confrelid
                JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
                JOIN pg_class child ON child.oid = fk.conrelid
                JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
                JOIN LATERAL unnest(fk.conkey, fk.confkey)
                     WITH ORDINALITY key_columns(child_attnum, parent_attnum, ord) ON TRUE
                JOIN pg_attribute child_column
                  ON child_column.attrelid = child.oid AND child_column.attnum = key_columns.child_attnum
                JOIN pg_attribute parent_column
                  ON parent_column.attrelid = parent.oid AND parent_column.attnum = key_columns.parent_attnum
                WHERE fk.contype = 'f'
                  AND parent_ns.nspname = 'public'
                  AND parent.relname = 'utilisateurs'
                GROUP BY child_ns.nspname, child.relname, fk.oid
                ORDER BY child_ns.nspname, child.relname, fk.oid
                """;

        private static final Set<String> TECHNICAL_ACCOUNT_TABLES = Set.of(
                "password_reset", "password_reset_token", "utilisateur_auth_state");

        @Autowired
        private JdbcTemplate jdbc;

        private final UtilisateurRepository utilisateurs;
        private final RoleRepository roles;
        private final ManagerRepository managers;
        private final PasswordEncoder passwordEncoder;
        private final UtilisateurAuthStateService authStateService;
        private final boolean authStateEnabled;

        public UtilisateurService(
                UtilisateurRepository utilisateurs,
                RoleRepository roles,
                ManagerRepository managers,
                PasswordEncoder passwordEncoder,
                UtilisateurAuthStateService authStateService,
                @Value("${app.security.auth-state.enabled:false}") boolean authStateEnabled) {
        this.utilisateurs = utilisateurs;
        this.roles = roles;
        this.managers = managers;
        this.passwordEncoder = passwordEncoder;
        this.authStateService = authStateService;
        this.authStateEnabled = authStateEnabled;
        }

        @Transactional(readOnly = true)
        public List<ManagerOption> getManagersByService(Integer serviceId) {
                if (serviceId == null || serviceId < 1) {
                        throw new IllegalArgumentException("Sélectionnez un service valide.");
                }
                return managers.findActifsByService(serviceId);
        }

        @Transactional(readOnly = true)
        public List<UtilisateurResponse> getAll() {
        return utilisateurs.findAll()
                .stream()
                .map(this::reponse)
                .toList();
        }

        @Transactional(readOnly = true)
        public UtilisateurResponse getById(String matricule) {
        return reponse(trouverUtilisateur(matricule));
        }

        @Transactional
        public UtilisateurResponse create(UtilisateurRequest request) {
        String matricule = request.matricule().trim();
        String email = request.email().trim();

        if (utilisateurs.existsByEmailIgnoreCase(email)) {
                throw new IllegalArgumentException(
                "Un utilisateur possède déjà cet email.");
        }

        if (utilisateurs.existsByMatricule(matricule)) {
                throw new IllegalArgumentException(
                "Un utilisateur possède déjà ce matricule.");
        }

        Integer roleId = roles.findIdByCode(request.roleCode())
                .orElseThrow(() -> new IllegalArgumentException(
                        "Rôle introuvable : " + request.roleCode()));

        Integer serviceId = parseServiceId(request.service());
        verifierService(serviceId);
        Integer managerId = managerPourDemandeur(request.roleCode(), request.managerId(), serviceId);

        Utilisateur utilisateur = new Utilisateur();

        utilisateur.setMatricule(matricule);
        utilisateur.setNom(request.nom().trim());
        utilisateur.setPrenom(request.prenom().trim());
        utilisateur.setEmail(email);
        utilisateur.setTelephone(blankToNull(request.telephone()));
        utilisateur.setPassword(
                passwordEncoder.encode(request.password()));
        utilisateur.setRole(roleId);

        utilisateur.setService(serviceId);
        utilisateur.setManagerId(managerId);

        Utilisateur saved = utilisateurs.save(utilisateur);
        if (authStateEnabled) authStateService.ensureState(saved.getId());
        return reponse(saved);
    }

    @Transactional
    public UtilisateurResponse changerRole(
            String matricule, String roleCode) {
                return changerRole(matricule, roleCode, null, null);
        }

        @Transactional
        public UtilisateurResponse changerRole(
                String matricule, String roleCode, String acteur, String motif) {

        Utilisateur utilisateur = trouverUtilisateur(matricule);

        Integer roleId = roles.findIdByCode(roleCode)
                .orElseThrow(() -> new IllegalArgumentException(
                        "Rôle introuvable : " + roleCode));

        String ancienRole = utilisateur.getRole() == null ? null
                : roles.findCodeById(utilisateur.getRole()).orElse(null);
        if ("ADMIN".equalsIgnoreCase(ancienRole)
                && !"ADMIN".equalsIgnoreCase(roleCode)
                && utilisateur.isActif() && utilisateurs.countActiveAdmins() <= 1) {
                throw new IllegalArgumentException("Impossible de retirer le rôle au dernier administrateur actif.");
        }

        if ("DEMANDEUR".equalsIgnoreCase(roleCode)
                && (utilisateur.getManagerId() == null
                || !managers.isActiveManagerOfService(utilisateur.getManagerId(), utilisateur.getService()))) {
                throw new IllegalArgumentException(
                        "Affectez un Manager actif du même service avant de donner le rôle DEMANDEUR.");
        }

        utilisateur.setRole(roleId);

        Utilisateur saved = utilisateurs.save(utilisateur);
        if (acteur != null && !acteur.isBlank()) {
                jdbc.update("""
                        INSERT INTO public.historique_changement_role
                            (utilisateur_id, acteur_id, ancien_role, nouveau_role, motif)
                        SELECT ?, a.id, ?, ?, ?
                        FROM public.utilisateurs a
                        WHERE lower(a.matricule)=lower(?) OR lower(a.email)=lower(?)
                        LIMIT 1
                        """, saved.getId(), ancienRole, roleCode.trim(), motif.trim(), acteur.trim(), acteur.trim());
        }
        return reponse(saved);
    }

        @Transactional
        public UtilisateurResponse update(String matricule, UtilisateurUpdateRequest request) {
        return update(matricule, request, null);
        }

        @Transactional
        public UtilisateurResponse update(String matricule, UtilisateurUpdateRequest request, String acteur) {
        Utilisateur utilisateur = trouverUtilisateur(matricule);
        String ancienRole = utilisateur.getRole() == null ? null
                : roles.findCodeById(utilisateur.getRole()).orElse(null);
        if (utilisateur.isActif() && "ADMIN".equalsIgnoreCase(ancienRole)
                && !"ADMIN".equalsIgnoreCase(request.roleCode())
                && utilisateurs.countActiveAdmins() <= 1) {
                throw new IllegalArgumentException("Impossible de retirer le rôle au dernier administrateur actif.");
        }
        String email = request.email().trim();
        if (utilisateurs.existsByEmailIgnoreCaseAndMatriculeNot(email, matricule)) {
                throw new IllegalArgumentException("Un utilisateur possède déjà cet email.");
        }
        Integer roleId = roles.findIdByCode(request.roleCode())
                .orElseThrow(() -> new IllegalArgumentException("Rôle introuvable : " + request.roleCode()));
        Integer serviceId = parseServiceId(request.service());
        verifierService(serviceId);
        Integer managerId = utilisateur.getManagerId();
        if ("DEMANDEUR".equalsIgnoreCase(request.roleCode())) {
                managerId = request.managerId() != null ? request.managerId() : managerId;
                managerId = managerPourDemandeur(request.roleCode(), managerId, serviceId);
        }
        utilisateur.setNom(request.nom().trim());
        utilisateur.setPrenom(request.prenom().trim());
        utilisateur.setEmail(email);
        utilisateur.setTelephone(blankToNull(request.telephone()));
        utilisateur.setRole(roleId);
        utilisateur.setService(serviceId);
        utilisateur.setManagerId(managerId);
        Utilisateur saved = utilisateurs.save(utilisateur);
        if (acteur != null && !acteur.isBlank() && !java.util.Objects.equals(ancienRole, request.roleCode())) {
                jdbc.update("""
                        INSERT INTO public.historique_changement_role
                            (utilisateur_id, acteur_id, ancien_role, nouveau_role, motif)
                        SELECT ?, a.id, ?, ?, 'Modification du rôle depuis la fiche utilisateur'
                        FROM public.utilisateurs a
                        WHERE lower(a.matricule)=lower(?) OR lower(a.email)=lower(?)
                        LIMIT 1
                        """, saved.getId(), ancienRole, request.roleCode().trim(), acteur.trim(), acteur.trim());
        }
        return reponse(saved);
        }

        private void verifierService(Integer serviceId) {
                if (!managers.serviceExists(serviceId)) {
                        throw new IllegalArgumentException("Service introuvable.");
                }
        }

        private UtilisateurResponse reponse(Utilisateur utilisateur) {
                String roleCode = utilisateur.getRole() == null ? null
                        : roles.findCodeById(utilisateur.getRole()).orElse(null);
                return UtilisateurResponse.from(utilisateur, roleCode);
        }

        private Integer managerPourDemandeur(String roleCode, Integer managerId, Integer serviceId) {
                if (!"DEMANDEUR".equalsIgnoreCase(roleCode)) return null;
                if (managerId == null) {
                        throw new IllegalArgumentException("Un Manager responsable est obligatoire pour un Demandeur.");
                }
                if (!managers.isActiveManagerOfService(managerId, serviceId)) {
                        throw new IllegalArgumentException(
                                "Le Manager sélectionné doit être actif, avoir le rôle MANAGER et appartenir au même service.");
                }
                return managerId;
        }

        private String blankToNull(String value) {
                return value == null || value.isBlank() ? null : value.trim();
        }

        private Integer parseServiceId(String service) {
                try {
                        int serviceId = Integer.parseInt(service.trim());
                        if (serviceId < 1) throw new NumberFormatException();
                        return serviceId;
                } catch (NumberFormatException exception) {
                        throw new IllegalArgumentException("L'identifiant du service doit être un nombre valide.");
                }
        }

        @Transactional
        public UtilisateurResponse deactivate(String matricule, String currentMatricule) {
        if (matricule.equals(currentMatricule)) {
                throw new IllegalArgumentException("Vous ne pouvez pas désactiver votre propre compte administrateur.");
        }
        Utilisateur utilisateur = trouverUtilisateur(matricule);
        String role = utilisateur.getRole() == null ? null
                : roles.findCodeById(utilisateur.getRole()).orElse(null);
        if (utilisateur.isActif() && "ADMIN".equalsIgnoreCase(role)
                && utilisateurs.countActiveAdmins() <= 1) {
                throw new IllegalArgumentException("Impossible de désactiver le dernier administrateur actif.");
        }
        utilisateur.setActif(false);
        return reponse(utilisateurs.save(utilisateur));
        }

        @Transactional
        public UtilisateurResponse reactivate(String matricule) {
        Utilisateur utilisateur = trouverUtilisateur(matricule);
        utilisateur.setActif(true);
        return reponse(utilisateurs.save(utilisateur));
        }

        @Transactional(readOnly = true)
        public SuppressionDefinitiveEligibilityResponse verifierSuppressionDefinitive(
                String matricule, String acteur) {
                Utilisateur utilisateur = trouverUtilisateur(matricule);
                List<ForeignKeyDependency> dependances = trouverDependances(utilisateur.getId());
                String refus = raisonRefusSuppression(utilisateur, acteur, dependances);
                return new SuppressionDefinitiveEligibilityResponse(refus == null, refus);
        }

        @Transactional
        public void supprimerDefinitivement(String matricule, String acteur) {
                Utilisateur candidat = trouverUtilisateur(matricule);
                if (estCompteActeur(candidat, acteur)) {
                        throw new IllegalArgumentException("Vous ne pouvez pas supprimer définitivement votre propre compte.");
                }

                String role = codeRole(candidat);
                if (candidat.isActif() && "ADMIN".equalsIgnoreCase(role)
                        && utilisateurs.findActiveAdminsForUpdate().size() <= 1) {
                        throw new IllegalArgumentException("Impossible de supprimer le dernier administrateur actif.");
                }

                Utilisateur utilisateur = utilisateurs.findByIdForUpdate(candidat.getId())
                        .orElseThrow(() -> new IllegalArgumentException("Utilisateur introuvable."));
                List<ForeignKeyDependency> dependances = trouverDependances(utilisateur.getId());
                String refus = raisonRefusSuppression(utilisateur, acteur, dependances);
                if (refus != null) {
                        throw new IllegalArgumentException(refus);
                }

                supprimerDonneesTechniques(dependances, utilisateur.getId());
                utilisateurs.delete(utilisateur);
        }

        private String raisonRefusSuppression(
                Utilisateur utilisateur, String acteur, List<ForeignKeyDependency> dependances) {
                if (estCompteActeur(utilisateur, acteur)) {
                        return "Vous ne pouvez pas supprimer définitivement votre propre compte.";
                }
                if (utilisateur.isActif() && "ADMIN".equalsIgnoreCase(codeRole(utilisateur))) {
                        if (utilisateurs.countActiveAdmins() <= 1) {
                                return "Impossible de supprimer le dernier administrateur actif.";
                        }
                }

                List<ForeignKeyDependency> dependancesBloquantes = dependances.stream()
                        .filter(dependance -> !estDonneeTechnique(dependance))
                        .toList();
                if (!dependancesBloquantes.isEmpty()) {
                        String tables = dependancesBloquantes.stream()
                                .map(ForeignKeyDependency::nomTable)
                                .distinct()
                                .sorted()
                                .reduce((gauche, droite) -> gauche + ", " + droite)
                                .orElse("");
                        return "Suppression définitive impossible : le compte est référencé par " + tables
                                + ". Les données métier et historiques sont conservées.";
                }
                return null;
        }

        private List<ForeignKeyDependency> trouverDependances(Integer utilisateurId) {
                List<Map<String, Object>> contraintes = jdbc.queryForList(FOREIGN_KEY_DEPENDENCIES_QUERY);
                List<ForeignKeyDependency> trouvees = new ArrayList<>();
                for (Map<String, Object> contrainte : contraintes) {
                        String schema = String.valueOf(contrainte.get("schema_name"));
                        String table = String.valueOf(contrainte.get("table_name"));
                        List<String> colonnesEnfant = decouperColonnes(contrainte.get("child_columns"));
                        List<String> colonnesParent = decouperColonnes(contrainte.get("parent_columns"));
                        if (colonnesEnfant.size() != colonnesParent.size() || colonnesEnfant.isEmpty()) {
                                throw new IllegalStateException("Impossible d'inspecter une clé étrangère vers public.utilisateurs.");
                        }

                        String jointure = java.util.stream.IntStream.range(0, colonnesEnfant.size())
                                .mapToObj(index -> "enfant." + citer(colonnesEnfant.get(index))
                                        + " = parent." + citer(colonnesParent.get(index)))
                                .reduce((gauche, droite) -> gauche + " AND " + droite)
                                .orElseThrow();
                        String tableQualifiee = citer(schema) + "." + citer(table);
                        String sqlExiste = "SELECT EXISTS (SELECT 1 FROM " + tableQualifiee
                                + " enfant JOIN public.utilisateurs parent ON " + jointure
                                + " WHERE parent.\"id\" = ? LIMIT 1)";
                        Boolean existe = jdbc.queryForObject(sqlExiste, Boolean.class, utilisateurId);
                        if (Boolean.TRUE.equals(existe)) {
                                trouvees.add(new ForeignKeyDependency(schema, table, colonnesEnfant,
                                        colonnesParent, jointure));
                        }
                }
                return trouvees;
        }

        private void supprimerDonneesTechniques(List<ForeignKeyDependency> dependances, Integer utilisateurId) {
                for (ForeignKeyDependency dependance : dependances) {
                        if (!estDonneeTechnique(dependance)) continue;
                        String sql = "DELETE FROM " + citer(dependance.schema()) + "." + citer(dependance.table())
                                + " enfant USING public.utilisateurs parent WHERE " + dependance.jointure()
                                + " AND parent.\"id\" = ?";
                        jdbc.update(sql, utilisateurId);
                }
        }

        private boolean estDonneeTechnique(ForeignKeyDependency dependance) {
                return "public".equals(dependance.schema())
                        && TECHNICAL_ACCOUNT_TABLES.contains(dependance.table());
        }

        private List<String> decouperColonnes(Object valeur) {
                if (valeur == null) return List.of();
                return java.util.Arrays.asList(valeur.toString().split(String.valueOf((char) 31), -1));
        }

        private String citer(String identifiant) {
                return "\"" + identifiant.replace("\"", "\"\"") + "\"";
        }

        private boolean estCompteActeur(Utilisateur utilisateur, String acteur) {
                return utilisateur.getMatricule() != null && acteur != null
                        && utilisateur.getMatricule().equalsIgnoreCase(acteur);
        }

        private String codeRole(Utilisateur utilisateur) {
                return utilisateur.getRole() == null ? null
                        : roles.findCodeById(utilisateur.getRole()).orElse(null);
        }

        private record ForeignKeyDependency(
                String schema,
                String table,
                List<String> childColumns,
                List<String> parentColumns,
                String jointure) {
                private String nomTable() { return schema + "." + table; }
        }

    private Utilisateur trouverUtilisateur(String matricule) {
        return utilisateurs.findByMatricule(matricule)
                .orElseThrow(() -> new IllegalArgumentException(
                        "Utilisateur introuvable."));
    }
}
