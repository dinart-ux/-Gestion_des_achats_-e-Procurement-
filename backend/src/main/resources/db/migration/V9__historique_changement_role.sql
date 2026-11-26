CREATE TABLE historique_changement_role (
    id BIGSERIAL PRIMARY KEY,
    utilisateur_id INT NOT NULL REFERENCES utilisateurs(id),
    acteur_id INT NOT NULL REFERENCES utilisateurs(id),
    date_changement TIMESTAMP NOT NULL DEFAULT NOW(),
    ancien_role VARCHAR(30) NOT NULL,
    nouveau_role VARCHAR(30) NOT NULL,
    motif TEXT NOT NULL CHECK (length(trim(motif)) > 0)
);

CREATE INDEX idx_historique_changement_role_utilisateur_date
    ON historique_changement_role (utilisateur_id, date_changement DESC);
