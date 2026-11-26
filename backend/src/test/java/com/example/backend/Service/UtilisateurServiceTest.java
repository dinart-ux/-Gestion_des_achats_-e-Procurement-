package com.example.backend.Service;

import com.example.backend.DTO.UtilisateurRequest;
import com.example.backend.DTO.UtilisateurUpdateRequest;
import com.example.backend.Models.Utilisateur;
import com.example.backend.Repository.UtilisateurRepository;
import com.example.backend.Repository.RoleRepository;
import com.example.backend.Repository.ManagerRepository;
import com.example.backend.Controlleur.UtilisateurController;
import com.example.backend.security.LegacyAwarePasswordEncoder;
import org.springframework.jdbc.core.JdbcTemplate;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.util.Optional;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.verify;

class UtilisateurServiceTest {

        private final UtilisateurRepository utilisateurs =
        mock(UtilisateurRepository.class);

        private final RoleRepository roles =
        mock(RoleRepository.class);

        private final ManagerRepository managers = mock(ManagerRepository.class);

        private final UtilisateurAuthStateService authStateService =
                mock(UtilisateurAuthStateService.class);

        private final JdbcTemplate jdbc = mock(JdbcTemplate.class);

        private final LegacyAwarePasswordEncoder passwordEncoder =new LegacyAwarePasswordEncoder();

        private final UtilisateurService utilisateurService =
                new UtilisateurService(
                        utilisateurs,
                        roles,
                        managers,
                        passwordEncoder,
                        authStateService,
                        false
                );

        {
                org.springframework.test.util.ReflectionTestUtils.setField(utilisateurService, "jdbc", jdbc);
        }

        @Test
        void creationHashLeMotDePasseEtRetourneUnDto() {

                when(utilisateurs.existsByEmailIgnoreCase("amina@example.test"))
                        .thenReturn(false);

                when(utilisateurs.existsByMatricule("M-10"))
                        .thenReturn(false);

                when(roles.findIdByCode("DEMANDEUR"))
                        .thenReturn(Optional.of(1));
                when(roles.findCodeById(1)).thenReturn(Optional.of("DEMANDEUR"));
                when(managers.serviceExists(1)).thenReturn(true);
                when(managers.isActiveManagerOfService(20, 1)).thenReturn(true);

                when(utilisateurs.save(any(Utilisateur.class)))
                        .thenAnswer(invocation -> invocation.getArgument(0));

                var response = utilisateurService.create(
                        new UtilisateurRequest(
                                "M-10",
                                "Diallo",
                                "Amina",
                                " amina@example.test ",
                                "mot-de-passe-123",
                                "DEMANDEUR",
                                "1",
                                20,
                                "+33123456789"
                        )
                );

                assertEquals("amina@example.test", response.email());
                assertEquals("M-10", response.id());
                assertEquals("M-10", response.matricule());
                assertEquals("1", response.role());
                assertEquals("DEMANDEUR", response.roleCode());
                assertEquals("+33123456789", response.telephone());

                ArgumentCaptor<Utilisateur> captor =
                        ArgumentCaptor.forClass(Utilisateur.class);

                verify(utilisateurs).save(captor.capture());

                Utilisateur saved = captor.getValue();

                assertEquals(1, saved.getRole());
                assertEquals(20, saved.getManagerId());
                assertEquals("+33123456789", saved.getTelephone());
                assertNotEquals("mot-de-passe-123", saved.getPassword());

                assertTrue(
                        passwordEncoder.matches(
                                "mot-de-passe-123",
                                saved.getPassword()
                        )
                );
        }

        @Test
        void deuxDemandeursPeuventAvoirDesManagersDifferentsDansLeMemeService() {
                when(utilisateurs.existsByEmailIgnoreCase("a@example.test")).thenReturn(false);
                when(utilisateurs.existsByEmailIgnoreCase("b@example.test")).thenReturn(false);
                when(utilisateurs.existsByMatricule("A-1")).thenReturn(false);
                when(utilisateurs.existsByMatricule("B-1")).thenReturn(false);
                when(roles.findIdByCode("DEMANDEUR")).thenReturn(Optional.of(1));
                when(managers.serviceExists(1)).thenReturn(true);
                when(managers.isActiveManagerOfService(20, 1)).thenReturn(true);
                when(managers.isActiveManagerOfService(21, 1)).thenReturn(true);
                when(utilisateurs.save(any(Utilisateur.class))).thenAnswer(invocation -> invocation.getArgument(0));

                utilisateurService.create(new UtilisateurRequest("A-1", "Nom", "A", "a@example.test",
                        "mot-de-passe-123", "DEMANDEUR", "1", 20, null));
                utilisateurService.create(new UtilisateurRequest("B-1", "Nom", "B", "b@example.test",
                        "mot-de-passe-123", "DEMANDEUR", "1", 21, null));

                ArgumentCaptor<Utilisateur> captor = ArgumentCaptor.forClass(Utilisateur.class);
                verify(utilisateurs, org.mockito.Mockito.times(2)).save(captor.capture());
                assertEquals(java.util.List.of(20, 21), captor.getAllValues().stream()
                        .map(Utilisateur::getManagerId).toList());
        }

        @Test
        void refuseManagerAbsentOuInvalidePourUnDemandeur() {
                when(utilisateurs.existsByEmailIgnoreCase("a@example.test")).thenReturn(false);
                when(utilisateurs.existsByMatricule("A-1")).thenReturn(false);
                when(roles.findIdByCode("DEMANDEUR")).thenReturn(Optional.of(1));
                when(managers.serviceExists(1)).thenReturn(true);
                when(managers.isActiveManagerOfService(99, 1)).thenReturn(false);

                var sansManager = new UtilisateurRequest("A-1", "Nom", "A", "a@example.test",
                        "mot-de-passe-123", "DEMANDEUR", "1", null, null);
                org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException.class,
                        () -> utilisateurService.create(sansManager));

                var managerIncorrect = new UtilisateurRequest("A-1", "Nom", "A", "a@example.test",
                        "mot-de-passe-123", "DEMANDEUR", "1", 99, null);
                org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException.class,
                        () -> utilisateurService.create(managerIncorrect));
                verify(utilisateurs, org.mockito.Mockito.never()).save(any(Utilisateur.class));
        }

        @Test
        void lesAutresRolesNeDoiventPasEtreAssociesAUnManager() {
                when(utilisateurs.existsByEmailIgnoreCase("achats@example.test")).thenReturn(false);
                when(utilisateurs.existsByMatricule("ACH-1")).thenReturn(false);
                when(roles.findIdByCode("SERVICE_ACHATS")).thenReturn(Optional.of(3));
                when(managers.serviceExists(1)).thenReturn(true);
                when(utilisateurs.save(any(Utilisateur.class))).thenAnswer(invocation -> invocation.getArgument(0));

                utilisateurService.create(new UtilisateurRequest("ACH-1", "Nom", "A", "achats@example.test",
                        "mot-de-passe-123", "SERVICE_ACHATS", "1", null, null));

                ArgumentCaptor<Utilisateur> captor = ArgumentCaptor.forClass(Utilisateur.class);
                verify(utilisateurs).save(captor.capture());
                assertEquals(null, captor.getValue().getManagerId());
        }

        @Test
        void laModificationConserveLesInformationsEtValideLeManagerDuDemandeur() {
                Utilisateur existant = new Utilisateur();
                existant.setMatricule("M-30");
                existant.setNom("Ancien nom");
                existant.setPrenom("Amina");
                existant.setEmail("amina@example.test");
                existant.setPassword("hash-existant");
                existant.setRole(1);
                existant.setService(1);
                existant.setManagerId(20);
                when(utilisateurs.findByMatricule("M-30")).thenReturn(Optional.of(existant));
                when(utilisateurs.existsByEmailIgnoreCaseAndMatriculeNot("amina@example.test", "M-30"))
                        .thenReturn(false);
                when(roles.findIdByCode("DEMANDEUR")).thenReturn(Optional.of(1));
                when(managers.isActiveManagerOfService(21, 1)).thenReturn(true);
                when(managers.serviceExists(1)).thenReturn(true);
                when(utilisateurs.save(any(Utilisateur.class))).thenAnswer(invocation -> invocation.getArgument(0));

                utilisateurService.update("M-30", new UtilisateurUpdateRequest(
                        "Nouveau nom", "Amina", "amina@example.test", "DEMANDEUR", "1", 21, "+33987654321"));

                assertEquals("M-30", existant.getMatricule());
                assertEquals("hash-existant", existant.getPassword());
                assertEquals("Nouveau nom", existant.getNom());
                assertEquals(21, existant.getManagerId());
                assertEquals("+33987654321", existant.getTelephone());
        }

        @Test
        void lesRoutesDeGestionRestentReserveesAuxAdministrateurs() {
                var authorization = UtilisateurController.class
                        .getAnnotation(org.springframework.security.access.prepost.PreAuthorize.class);
                assertEquals("hasRole('ADMIN')", authorization.value());
        }

        @Test
        void refuseDeRetirerLeRoleAuDernierAdminActif() {
                Utilisateur admin = new Utilisateur();
                admin.setMatricule("ADM-1"); admin.setRole(9); admin.setActif(true);
                when(utilisateurs.findByMatricule("ADM-1")).thenReturn(Optional.of(admin));
                when(roles.findIdByCode("DEMANDEUR")).thenReturn(Optional.of(1));
                when(roles.findCodeById(9)).thenReturn(Optional.of("ADMIN"));
                when(utilisateurs.countActiveAdmins()).thenReturn(1L);

                org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException.class,
                        () -> utilisateurService.changerRole("ADM-1", "DEMANDEUR"));
                org.mockito.Mockito.verify(utilisateurs, org.mockito.Mockito.never()).save(any());
        }

        @Test
        void refuseDeDesactiverLeDernierAdminActif() {
                Utilisateur admin = new Utilisateur();
                admin.setMatricule("ADM-1"); admin.setRole(9); admin.setActif(true);
                when(utilisateurs.findByMatricule("ADM-1")).thenReturn(Optional.of(admin));
                when(roles.findCodeById(9)).thenReturn(Optional.of("ADMIN"));
                when(utilisateurs.countActiveAdmins()).thenReturn(1L);

                org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException.class,
                        () -> utilisateurService.deactivate("ADM-1", "ADM-2"));
                org.mockito.Mockito.verify(utilisateurs, org.mockito.Mockito.never()).save(any());
        }

        @Test
        void reactiverNeChangeQueLeStatutDuCompte() {
                Utilisateur utilisateur = new Utilisateur();
                utilisateur.setId(31);
                utilisateur.setMatricule("U-INACTIF");
                utilisateur.setNom("Diallo");
                utilisateur.setPrenom("Amina");
                utilisateur.setEmail("amina@example.test");
                utilisateur.setPassword("hash-bcrypt-existant");
                utilisateur.setRole(4);
                utilisateur.setService(2);
                utilisateur.setManagerId(17);
                utilisateur.setTelephone("+33123456789");
                utilisateur.setActif(false);
                when(utilisateurs.findByMatricule("U-INACTIF")).thenReturn(Optional.of(utilisateur));
                when(roles.findCodeById(4)).thenReturn(Optional.of("DEMANDEUR"));
                when(utilisateurs.save(any(Utilisateur.class)))
                        .thenAnswer(invocation -> invocation.getArgument(0));

                var response = utilisateurService.reactivate("U-INACTIF");

                assertTrue(response.actif());
                assertEquals("U-INACTIF", utilisateur.getMatricule());
                assertEquals("hash-bcrypt-existant", utilisateur.getPassword());
                assertEquals(4, utilisateur.getRole());
                assertEquals("Amina", utilisateur.getPrenom());
                verify(utilisateurs).save(utilisateur);
        }

        @Test
        void reactiverRefuseUnUtilisateurInexistant() {
                when(utilisateurs.findByMatricule("INCONNU")).thenReturn(Optional.empty());

                org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException.class,
                        () -> utilisateurService.reactivate("INCONNU"));
                org.mockito.Mockito.verify(utilisateurs, org.mockito.Mockito.never()).save(any());
        }

        @Test
        void supprimeDefinitivementUnUtilisateurSansDependance() {
                Utilisateur utilisateur = utilisateurSupprimable("U-LIBRE", 4, false);
                when(utilisateurs.findByMatricule("U-LIBRE")).thenReturn(Optional.of(utilisateur));
                when(utilisateurs.findByIdForUpdate(41)).thenReturn(Optional.of(utilisateur));
                when(jdbc.queryForList(anyString())).thenReturn(List.of());

                utilisateurService.supprimerDefinitivement("U-LIBRE", "ADM-1");

                verify(utilisateurs).delete(utilisateur);
        }

        @Test
        void supprimeExplicitementLesDependancesTechniquesSansToucherAuxDonneesMetier() {
                Utilisateur utilisateur = utilisateurSupprimable("U-TECH", 4, false);
                when(utilisateurs.findByMatricule("U-TECH")).thenReturn(Optional.of(utilisateur));
                when(utilisateurs.findByIdForUpdate(41)).thenReturn(Optional.of(utilisateur));
                when(jdbc.queryForList(anyString())).thenReturn(List.of(Map.of(
                        "schema_name", "public",
                        "table_name", "password_reset_token",
                        "child_columns", "utilisateur_id",
                        "parent_columns", "id")));
                when(jdbc.queryForObject(anyString(), eq(Boolean.class), eq(41))).thenReturn(true);

                utilisateurService.supprimerDefinitivement("U-TECH", "ADM-1");

                verify(jdbc).update(org.mockito.ArgumentMatchers.contains("DELETE FROM \"public\".\"password_reset_token\""), eq(41));
                verify(utilisateurs).delete(utilisateur);
        }

        @ParameterizedTest
        @ValueSource(strings = {
                "public.demande_achat", "public.validation", "public.bon_commande",
                "public.reception", "public.notification", "public.historique_statut",
                "public.historique_changement_role"
        })
        void refuseSuppressionSiUneDonneeMetierOuHistoriqueReferenceLeCompte(String table) {
                Utilisateur utilisateur = utilisateurSupprimable("U-LIE", 4, false);
                when(utilisateurs.findByMatricule("U-LIE")).thenReturn(Optional.of(utilisateur));
                when(utilisateurs.findByIdForUpdate(41)).thenReturn(Optional.of(utilisateur));
                when(jdbc.queryForList(anyString())).thenReturn(List.of(Map.of(
                        "schema_name", "public",
                        "table_name", table.substring("public.".length()),
                        "child_columns", "utilisateur_id",
                        "parent_columns", "id")));
                when(jdbc.queryForObject(anyString(), eq(Boolean.class), eq(41))).thenReturn(true);

                IllegalArgumentException error = org.junit.jupiter.api.Assertions.assertThrows(
                        IllegalArgumentException.class,
                        () -> utilisateurService.supprimerDefinitivement("U-LIE", "ADM-1"));

                assertTrue(error.getMessage().contains(table));
                org.mockito.Mockito.verify(utilisateurs, org.mockito.Mockito.never()).delete(any(Utilisateur.class));
                org.mockito.Mockito.verify(jdbc, org.mockito.Mockito.never()).update(anyString(), any(Object[].class));
        }

        @Test
        void refuseLaSuppressionDuCompteConnecte() {
                Utilisateur utilisateur = utilisateurSupprimable("ADM-1", 9, true);
                when(utilisateurs.findByMatricule("ADM-1")).thenReturn(Optional.of(utilisateur));

                org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException.class,
                        () -> utilisateurService.supprimerDefinitivement("ADM-1", "ADM-1"));

                org.mockito.Mockito.verify(utilisateurs, org.mockito.Mockito.never()).delete(any(Utilisateur.class));
        }

        @Test
        void refuseLaSuppressionDuDernierAdministrateurActif() {
                Utilisateur utilisateur = utilisateurSupprimable("ADM-CIBLE", 9, true);
                when(utilisateurs.findByMatricule("ADM-CIBLE")).thenReturn(Optional.of(utilisateur));
                when(roles.findCodeById(9)).thenReturn(Optional.of("ADMIN"));
                when(utilisateurs.findActiveAdminsForUpdate()).thenReturn(List.of(utilisateur));

                IllegalArgumentException error = org.junit.jupiter.api.Assertions.assertThrows(
                        IllegalArgumentException.class,
                        () -> utilisateurService.supprimerDefinitivement("ADM-CIBLE", "ADM-1"));

                assertTrue(error.getMessage().contains("dernier administrateur actif"));
                org.mockito.Mockito.verify(utilisateurs, org.mockito.Mockito.never()).delete(any(Utilisateur.class));
        }

        @Test
        void refuseLaSuppressionDUnUtilisateurInexistant() {
                when(utilisateurs.findByMatricule("INCONNU")).thenReturn(Optional.empty());

                org.junit.jupiter.api.Assertions.assertThrows(IllegalArgumentException.class,
                        () -> utilisateurService.supprimerDefinitivement("INCONNU", "ADM-1"));

                org.mockito.Mockito.verify(utilisateurs, org.mockito.Mockito.never()).delete(any(Utilisateur.class));
                org.mockito.Mockito.verifyNoInteractions(jdbc);
        }

        private Utilisateur utilisateurSupprimable(String matricule, int role, boolean actif) {
                Utilisateur utilisateur = new Utilisateur();
                utilisateur.setId(41);
                utilisateur.setMatricule(matricule);
                utilisateur.setRole(role);
                utilisateur.setActif(actif);
                return utilisateur;
        }

        @Test
        void journaliseLeChangementDeRoleAvecActeurEtMotif() {
                var jdbc = mock(org.springframework.jdbc.core.JdbcTemplate.class);
                org.springframework.test.util.ReflectionTestUtils.setField(utilisateurService, "jdbc", jdbc);
                Utilisateur utilisateur = new Utilisateur();
                utilisateur.setId(7); utilisateur.setMatricule("U-7"); utilisateur.setRole(2);
                utilisateur.setActif(true);
                when(utilisateurs.findByMatricule("U-7")).thenReturn(Optional.of(utilisateur));
                when(roles.findIdByCode("SERVICE_ACHATS")).thenReturn(Optional.of(3));
                when(roles.findCodeById(2)).thenReturn(Optional.of("MANAGER"));
                when(roles.findCodeById(3)).thenReturn(Optional.of("SERVICE_ACHATS"));
                when(utilisateurs.save(any(Utilisateur.class))).thenAnswer(invocation -> invocation.getArgument(0));

                utilisateurService.changerRole("U-7", "SERVICE_ACHATS", "admin@example.test", "Affectation achats");

                org.mockito.ArgumentCaptor<String> sql = org.mockito.ArgumentCaptor.forClass(String.class);
                verify(jdbc).update(sql.capture(), org.mockito.ArgumentMatchers.any(Object[].class));
                assertTrue(sql.getValue().contains("historique_changement_role"));
        }
}       
