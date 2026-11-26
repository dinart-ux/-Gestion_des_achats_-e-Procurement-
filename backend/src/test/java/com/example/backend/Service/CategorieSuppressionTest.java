package com.example.backend.Service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class CategorieSuppressionTest {
    private JdbcTemplate jdbc;
    private AchatWorkflowService service;

    @BeforeEach
    void setUp() {
        jdbc = mock(JdbcTemplate.class);
        service = new AchatWorkflowService(jdbc, null, null, null, null, false);
    }

    @Test
    void supprimeUneCategorieNonUtilisee() {
        when(jdbc.queryForObject(contains("ligne_demande"), eq(Boolean.class), eq(5)))
                .thenReturn(false);
        when(jdbc.queryForObject(contains("fournisseur_categorie"), eq(Boolean.class), eq(5)))
                .thenReturn(false);
        when(jdbc.update(anyString(), eq(5))).thenReturn(1);

        service.supprimerCategorie(5);

        verify(jdbc).update("DELETE FROM public.categorie WHERE id = ?", 5);
    }

    @Test
    void refuseCategorieLieeAUneDemandeSansLaSupprimer() {
        when(jdbc.queryForObject(contains("ligne_demande"), eq(Boolean.class), eq(5)))
                .thenReturn(true);
        when(jdbc.queryForObject(contains("fournisseur_categorie"), eq(Boolean.class), eq(5)))
                .thenReturn(false);

        assertThrows(IllegalStateException.class, () -> service.supprimerCategorie(5));
        verify(jdbc, never()).update(anyString(), eq(5));
    }

    @Test
    void refuseCategorieLieeAUnFournisseurSansLaSupprimer() {
        when(jdbc.queryForObject(contains("ligne_demande"), eq(Boolean.class), eq(5)))
                .thenReturn(false);
        when(jdbc.queryForObject(contains("fournisseur_categorie"), eq(Boolean.class), eq(5)))
                .thenReturn(true);

        assertThrows(IllegalStateException.class, () -> service.supprimerCategorie(5));

        verify(jdbc, never()).update(anyString(), eq(5));
    }

    @Test
    void signaleUneCategorieInexistante() {
        when(jdbc.queryForObject(contains("ligne_demande"), eq(Boolean.class), eq(404)))
                .thenReturn(false);
        when(jdbc.queryForObject(contains("fournisseur_categorie"), eq(Boolean.class), eq(404)))
                .thenReturn(false);
        when(jdbc.update(anyString(), eq(404))).thenReturn(0);

        assertThrows(IllegalArgumentException.class, () -> service.supprimerCategorie(404));
    }
}
