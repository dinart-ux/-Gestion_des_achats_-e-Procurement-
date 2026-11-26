
import { useEffect, useMemo, useState } from 'react';

import api from '../service/api';
import workflowApi from '../service/workflowApi';
import { getRoleCode } from '../service/roleUtils';

import ActionIconButton from '../components/ActionIconButton.jsx';
import IconActionButton from '../components/IconActionButton.jsx';
import { useToastMessages } from '../components/notifications/ToastContext';
import { useDialog } from '../components/dialogs/DialogContext.jsx';
import CustomSelect from '../components/CustomSelect.jsx';

import { ChevronLeft, ChevronRight } from 'lucide-react';

import './Utilisateurs.css';

const formulaireVide = {
  matricule: '',
  nom: '',
  prenom: '',
  email: '',
  telephone: '',
  password: '',
  passwordConfirmation: '',
  roleCode: '',
  service: '',
  managerId: '',
};

const TAILLE_PAGE = 5;

// ======================================================
// FONCTIONS UTILITAIRES
// ======================================================

function initials(user) {
  return (
    `${user.prenom?.trim()?.[0] || ''}${user.nom?.trim()?.[0] || ''}`
      .toUpperCase() || '?'
  );
}

function messageErreur(error) {
  return (
    error.response?.data?.message ||
    error.response?.data?.error ||
    error.message ||
    'Une erreur est survenue.'
  );
}

function messageErreurEligibilite(error) {
  const status = error.response?.status;
  if (status === 401 || status === 403) {
    return `Accès refusé (HTTP ${status}) : vérifiez votre session et le rôle ADMIN.`;
  }
  if (status) return `Vérification indisponible (HTTP ${status}).`;
  return messageErreur(error);
}

// ======================================================
// COMPOSANT PRINCIPAL
// ======================================================

export default function Utilisateurs() {
  const { confirm, prompt } = useDialog();
  // ----------------------------------------------------
  // ÉTATS
  // ----------------------------------------------------

  const [utilisateurs, setUtilisateurs] = useState([]);
  const [roles, setRoles] = useState([]);
  const [services, setServices] = useState([]);
  const [managers, setManagers] = useState([]);

  const [form, setForm] = useState(formulaireVide);
  const [editingId, setEditingId] = useState(null);

  const { setError, setSuccess } = useToastMessages();

  const [chargement, setChargement] = useState(true);
  const [chargementErreur, setChargementErreur] = useState(false);
  const [chargementServices, setChargementServices] = useState(true);
  const [chargementManagers, setChargementManagers] = useState(false);
  const [erreurManagers, setErreurManagers] = useState('');

  const [envoi, setEnvoi] = useState(false);
  const [eligibiliteSuppression, setEligibiliteSuppression] = useState({});

  // Recherche et filtres
  const [recherche, setRecherche] = useState('');
  const [filtreRole, setFiltreRole] = useState('');
  const [filtreStatut, setFiltreStatut] = useState('tous');

  // Pagination
  const [page, setPage] = useState(1);

  // ----------------------------------------------------
  // CHARGEMENT DES UTILISATEURS ET DES RÔLES
  // ----------------------------------------------------

  async function chargerDonnees() {
    setChargement(true);
    setChargementErreur(false);

    try {
      const [usersResponse, rolesResponse] = await Promise.all([
        api.get('/utilisateurs'),
        api.get('/roles'),
      ]);

      setUtilisateurs(
        Array.isArray(usersResponse.data) ? usersResponse.data : []
      );

      setRoles(
        Array.isArray(rolesResponse.data) ? rolesResponse.data : []
      );
    } catch (error) {
      setChargementErreur(true);
      setError(messageErreur(error));
    } finally {
      setChargement(false);
    }
  }

  useEffect(() => {
    chargerDonnees();
  }, []);

  // ----------------------------------------------------
  // CHARGEMENT DES SERVICES
  // ----------------------------------------------------

  useEffect(() => {
    let active = true;

    workflowApi
      .get('/services')
      .then(({ data }) => {
        if (active) {
          setServices(Array.isArray(data) ? data : []);
        }
      })
      .catch((error) => {
        if (active) {
          setServices([]);

          setError(
            `Impossible de charger les services : ${messageErreur(error)}`
          );
        }
      })
      .finally(() => {
        if (active) {
          setChargementServices(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  // ----------------------------------------------------
  // CHARGEMENT DES MANAGERS SELON LE SERVICE
  // ----------------------------------------------------

  useEffect(() => {
    if (form.roleCode !== 'DEMANDEUR' || !form.service) {
      setManagers([]);
      setErreurManagers('');
      setChargementManagers(false);

      return undefined;
    }

    let active = true;

    setChargementManagers(true);
    setErreurManagers('');

    api
      .get('/utilisateurs/managers', {
        params: {
          serviceId: form.service,
        },
      })
      .then(({ data }) => {
        if (active) {
          setManagers(Array.isArray(data) ? data : []);
        }
      })
      .catch((error) => {
        if (active) {
          setManagers([]);
          setErreurManagers(messageErreur(error));
        }
      })
      .finally(() => {
        if (active) {
          setChargementManagers(false);
        }
      });

    return () => {
      active = false;
    };
  }, [form.roleCode, form.service]);

  // ----------------------------------------------------
  // GESTION DU FORMULAIRE
  // ----------------------------------------------------

  const modifierChamp = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,

      ...(name === 'service' || name === 'roleCode'
        ? { managerId: '' }
        : {}),
    }));
  };

  // ----------------------------------------------------
  // MODIFICATION D'UN UTILISATEUR
  // ----------------------------------------------------

  const commencerModification = (user) => {
    setEditingId(user.matricule || user.id);

    setForm({
      matricule: user.matricule || user.id || '',
      nom: user.nom || '',
      prenom: user.prenom || '',
      email: user.email || '',
      telephone: user.telephone || '',

      password: '',
      passwordConfirmation: '',

      roleCode: getRoleCode(user.roleCode || user.role),

      service: user.service == null ? '' : String(user.service),

      managerId:
        user.managerId == null ? '' : String(user.managerId),
    });

    setError('');
    setSuccess('');
    setErreurManagers('');
  };

  // ----------------------------------------------------
  // ANNULATION DE LA MODIFICATION
  // ----------------------------------------------------

  const annulerModification = () => {
    setEditingId(null);
    setForm(formulaireVide);
    setManagers([]);
    setErreurManagers('');
    setError('');
    setSuccess('');
  };

  // ----------------------------------------------------
  // VALIDATION DU MANAGER
  // ----------------------------------------------------

  const managerSelectionValide = managers.some(
    (manager) => String(manager.id) === String(form.managerId)
  );

  // ----------------------------------------------------
  // ENREGISTREMENT D'UN UTILISATEUR
  // ----------------------------------------------------

  async function handleSubmit(event) {
    event.preventDefault();

    setEnvoi(true);
    setError('');
    setSuccess('');

    // Vérification des mots de passe
    if (
      !editingId &&
      form.password !== form.passwordConfirmation
    ) {
      setError('Les deux mots de passe ne correspondent pas.');
      setEnvoi(false);

      return;
    }

    // Préparation des données
    const payload = editingId
      ? {
          nom: form.nom.trim(),
          prenom: form.prenom.trim(),
          email: form.email.trim(),
          roleCode: form.roleCode,
          service: form.service,
          managerId:
            form.roleCode === 'DEMANDEUR'
              ? Number(form.managerId)
              : null,
          telephone: form.telephone.trim(),
        }
      : {
          matricule: form.matricule.trim(),
          nom: form.nom.trim(),
          prenom: form.prenom.trim(),
          email: form.email.trim(),
          password: form.password,
          roleCode: form.roleCode,
          service: form.service,
          managerId:
            form.roleCode === 'DEMANDEUR'
              ? Number(form.managerId)
              : null,
          telephone: form.telephone.trim(),
        };

    // Vérification du manager pour un demandeur
    if (
      form.roleCode === 'DEMANDEUR' &&
      !managerSelectionValide
    ) {
      setError(
        'Sélectionnez un Manager actif du même service pour ce Demandeur.'
      );

      setEnvoi(false);

      return;
    }

    try {
      if (editingId) {
        await api.put(
          `/utilisateurs/${encodeURIComponent(editingId)}`,
          payload
        );

        setSuccess('Utilisateur modifié avec succès.');
      } else {
        await api.post('/utilisateurs', payload);

        setSuccess('Utilisateur créé avec succès.');
      }

      setEditingId(null);
      setForm(formulaireVide);
      setManagers([]);

      await chargerDonnees();
    } catch (error) {
      setError(messageErreur(error));
    } finally {
      setEnvoi(false);
    }
  }

  // ----------------------------------------------------
  // DÉSACTIVATION D'UN UTILISATEUR
  // ----------------------------------------------------

  async function desactiver(user) {
    const matricule = user.matricule || user.id;

    const confirmation = await confirm(
      `Désactiver le compte de ${user.prenom} ${user.nom} (${matricule}) ? Les demandes et validations associées seront conservées.`,
      { title: 'Désactiver le compte', confirmLabel: 'Désactiver' }
    );

    if (!confirmation) return;

    setEnvoi(true);
    setError('');
    setSuccess('');

    try {
      await api.delete(
        `/utilisateurs/${encodeURIComponent(matricule)}`
      );

      setSuccess(
        'Utilisateur désactivé. Ses données métier ont été conservées.'
      );

      await chargerDonnees();
    } catch (error) {
      setError(messageErreur(error));
    } finally {
      setEnvoi(false);
    }
  }

  async function reactiver(user) {
    const matricule = user.matricule || user.id;

    const confirmation = await confirm(
      `Réactiver le compte de ${user.prenom} ${user.nom} (${matricule}) ? L'utilisateur pourra à nouveau accéder à l'application.`,
      { title: 'Réactiver le compte', confirmLabel: 'Réactiver', danger: false }
    );

    if (!confirmation) return;

    setEnvoi(true);
    setError('');
    setSuccess('');

    try {
      await api.patch(
        `/utilisateurs/${encodeURIComponent(matricule)}/reactiver`
      );

      setSuccess('Utilisateur réactivé avec succès.');
      await chargerDonnees();
    } catch (error) {
      setError(messageErreur(error));
    } finally {
      setEnvoi(false);
    }
  }

  async function supprimerDefinitivement(user) {
    const matricule = user.matricule || user.id;
    const saisie = await prompt(
      `Cette suppression est définitive. Les comptes liés à des demandes, validations, commandes, réceptions, notifications ou historiques ne peuvent pas être supprimés. Pour continuer, saisissez exactement le matricule ${matricule}.`,
      { title: 'Suppression définitive', label: `Saisissez le matricule ${matricule}`, placeholder: matricule, confirmLabel: 'Continuer' }
    );

    if (saisie === null) return;
    if (saisie !== matricule) {
      setError('Matricule incorrect : suppression définitive annulée.');
      return;
    }

    if (!await confirm(`Confirmer la suppression définitive du compte ${matricule} ?`, {
      title: 'Dernière confirmation', confirmLabel: 'Supprimer définitivement',
    })) return;

    setEnvoi(true);
    setError('');
    setSuccess('');

    try {
      await api.delete(
        `/utilisateurs/${encodeURIComponent(matricule)}/suppression-definitive`
      );
      setSuccess('Utilisateur supprimé définitivement.');
      await chargerDonnees();
    } catch (error) {
      setError(messageErreur(error));
    } finally {
      setEnvoi(false);
    }
  }

  // ----------------------------------------------------
  // RECHERCHE ET FILTRAGE
  // ----------------------------------------------------

  const utilisateursFiltres = useMemo(() => {
    const query = recherche.trim().toLocaleLowerCase('fr');

    return utilisateurs.filter((user) => {
      const role =
        getRoleCode(user.roleCode || user.role) ||
        user.roleLibelle ||
        '';

      const matchQuery =
        !query ||
        [
          user.nom,
          user.prenom,
          user.matricule,
          user.id,
          user.email,
        ].some((value) =>
          String(value || '').toLocaleLowerCase('fr').includes(query)
        );

      const matchRole =
        !filtreRole || role === filtreRole;

      const matchStatut =
        filtreStatut === 'tous' ||
        (filtreStatut === 'actif'
          ? user.actif === true
          : user.actif === false);

      return matchQuery && matchRole && matchStatut;
    });
  }, [utilisateurs, recherche, filtreRole, filtreStatut]);

  // ----------------------------------------------------
  // PAGINATION
  // ----------------------------------------------------

  const pagesTotal = Math.max(
    1,
    Math.ceil(utilisateursFiltres.length / TAILLE_PAGE)
  );

  const pageCourante = Math.min(page, pagesTotal);

  const utilisateursPage = useMemo(
    () => utilisateursFiltres.slice(
      (pageCourante - 1) * TAILLE_PAGE,
      pageCourante * TAILLE_PAGE
    ),
    [utilisateursFiltres, pageCourante]
  );

  useEffect(() => {
    let active = true;
    setEligibiliteSuppression({});

    Promise.all(utilisateursPage.map(async (user) => {
      const matricule = user.matricule || user.id;
      try {
        const { data } = await api.get(
          `/utilisateurs/${encodeURIComponent(matricule)}/suppression-definitive`
        );
        if (typeof data?.autorisee !== 'boolean') {
          return [matricule, { erreur: 'Réponse d’éligibilité invalide.' }];
        }
        return [matricule, {
          autorisee: data.autorisee,
          raison: typeof data.raison === 'string' ? data.raison : '',
        }];
      } catch (error) {
        // Une erreur reste distincte d'un refus métier et ne rend jamais l'action disponible.
        return [matricule, { erreur: messageErreurEligibilite(error) }];
      }
    })).then((resultats) => {
      if (active) setEligibiliteSuppression(Object.fromEntries(resultats));
    });

    return () => {
      active = false;
    };
  }, [utilisateursPage]);

  const reinitialiserFiltres = (setter) => (event) => {
    setter(event.target.value);
    setPage(1);
  };

  // ----------------------------------------------------
  // OPTIONS DES SELECT PERSONNALISÉS
  // ----------------------------------------------------

  const optionsServices = services.map((service) => ({
    value: String(service.id),
    label:
      service.nom ||
      service.libelle ||
      `Service ${service.id}`,
  }));

  const optionsRolesFormulaire = roles
    .filter(
      (role) =>
        String(role.code).toUpperCase() !== 'ADMIN'
    )
    .map((role) => ({
      value: role.code,
      label: role.libelle || role.code,
    }));

  const optionsManagers = managers.map((manager) => ({
    value: String(manager.id),
    label: `${manager.prenom} ${manager.nom} (${manager.matricule})`,
  }));

  const optionsRolesFiltre = roles.map((role) => ({
    value: role.code,
    label: role.libelle || role.code,
  }));

  const optionsStatuts = [
    { value: 'tous', label: 'Tous les statuts' },
    { value: 'actif', label: 'Actifs' },
    { value: 'inactif', label: 'Inactifs' },
  ];

  // ====================================================
  // AFFICHAGE
  // ====================================================

  return (
    <div className="utilisateurs-container">

      {/* EN-TÊTE DE LA PAGE */}

      <div className="users-page-heading">
        <div>
          <h2>Gestion des utilisateurs</h2>

          <p className="users-page-description">
            Gérez les accès, les rôles et les rattachements de votre organisation.
          </p>
        </div>

        <ActionIconButton
          icon="refresh"
          label="Actualiser"
          onClick={chargerDonnees}
          disabled={chargement || envoi}
          loading={chargement}
          className="users-refresh-button"
        />
      </div>

      <div className="utilisateurs-layout">

        {/* FORMULAIRE DE CRÉATION / MODIFICATION */}

        <section
          className="utilisateur-form-section"
          aria-labelledby="users-form-title"
        >
          <form
            className="utilisateur-form"
            onSubmit={handleSubmit}
          >
            <div className="users-card-heading">
              <div>
                <h3 id="users-form-title">
                  {editingId
                    ? 'Modifier un utilisateur'
                    : 'Créer un utilisateur'}
                </h3>

                <p>
                  {editingId
                    ? 'Mettez à jour les informations du compte.'
                    : 'Renseignez les informations du nouveau compte.'}
                </p>
              </div>
            </div>

            <div className="users-form-grid">

              {!editingId && (
                <div className="users-field">
                  <label htmlFor="matricule">
                    Matricule <span>*</span>
                  </label>

                  <input
                    id="matricule"
                    name="matricule"
                    value={form.matricule}
                    onChange={modifierChamp}
                    maxLength={20}
                    required
                    disabled={envoi}
                  />
                </div>
              )}

              <div className="users-field">
                <label htmlFor="prenom">
                  Prénom <span>*</span>
                </label>

                <input
                  id="prenom"
                  name="prenom"
                  value={form.prenom}
                  onChange={modifierChamp}
                  maxLength={100}
                  required
                  disabled={envoi}
                  autoComplete="given-name"
                />
              </div>

              <div className="users-field">
                <label htmlFor="nom">
                  Nom <span>*</span>
                </label>

                <input
                  id="nom"
                  name="nom"
                  value={form.nom}
                  onChange={modifierChamp}
                  maxLength={100}
                  required
                  disabled={envoi}
                  autoComplete="family-name"
                />
              </div>

              <div className="users-field users-field-full">
                <label htmlFor="email">
                  Adresse e-mail <span>*</span>
                </label>

                <input
                  id="email"
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={modifierChamp}
                  maxLength={150}
                  required
                  disabled={envoi}
                  autoComplete="email"
                />
              </div>

              <div className="users-field users-field-full">
                <label htmlFor="telephone">
                  Téléphone
                </label>

                <input
                  id="telephone"
                  name="telephone"
                  type="tel"
                  value={form.telephone}
                  onChange={modifierChamp}
                  maxLength={30}
                  disabled={envoi}
                  autoComplete="tel"
                />
              </div>

              {/* SELECT SERVICE */}

              <div className="users-field">
                <label htmlFor="service">
                  Service <span>*</span>
                </label>

                <CustomSelect
                  id="service"
                  name="service"
                  value={form.service}
                  onChange={modifierChamp}
                  options={optionsServices}
                  placeholder={
                    chargementServices
                      ? 'Chargement…'
                      : 'Sélectionner un service'
                  }
                  required
                  disabled={envoi || chargementServices}
                />

                {!chargementServices && services.length === 0 && (
                  <small role="alert">
                    Aucun service disponible.
                  </small>
                )}
              </div>

              {/* SELECT RÔLE */}

              <div className="users-field">
                <label htmlFor="roleCode">
                  Rôle <span>*</span>
                </label>

                <CustomSelect
                  id="roleCode"
                  name="roleCode"
                  value={form.roleCode}
                  onChange={modifierChamp}
                  options={optionsRolesFormulaire}
                  placeholder="Sélectionner un rôle"
                  required
                  disabled={envoi}
                />
              </div>

              {/* SELECT MANAGER */}

              {form.roleCode === 'DEMANDEUR' && (
                <div className="users-field users-field-full">
                  <label htmlFor="managerId">
                    Manager responsable <span>*</span>
                  </label>

                  <CustomSelect
                    id="managerId"
                    name="managerId"
                    value={form.managerId}
                    onChange={modifierChamp}
                    options={optionsManagers}
                    placeholder={
                      chargementManagers
                        ? 'Chargement des managers…'
                        : 'Sélectionner un manager'
                    }
                    required
                    disabled={
                      envoi ||
                      chargementManagers ||
                      !form.service
                    }
                  />

                  {!chargementManagers &&
                    !erreurManagers &&
                    form.service &&
                    managers.length === 0 && (
                      <small role="alert">
                        Aucun Manager actif n’est disponible pour ce service.
                      </small>
                    )}

                  {erreurManagers && (
                    <small role="alert">
                      Impossible de charger les managers : {erreurManagers}
                    </small>
                  )}
                </div>
              )}

              {!editingId && (
                <>
                  <div className="users-field">
                    <label htmlFor="password">
                      Mot de passe <span>*</span>
                    </label>

                    <input
                      id="password"
                      name="password"
                      type="password"
                      value={form.password}
                      onChange={modifierChamp}
                      minLength={8}
                      maxLength={72}
                      autoComplete="new-password"
                      required
                      disabled={envoi}
                    />
                  </div>

                  <div className="users-field">
                    <label htmlFor="passwordConfirmation">
                      Confirmer le mot de passe <span>*</span>
                    </label>

                    <input
                      id="passwordConfirmation"
                      name="passwordConfirmation"
                      type="password"
                      value={form.passwordConfirmation}
                      onChange={modifierChamp}
                      minLength={8}
                      maxLength={72}
                      autoComplete="new-password"
                      required
                      disabled={envoi}
                    />
                  </div>
                </>
              )}

            </div>

            <div className="users-form-actions">
              {editingId && (
                <IconActionButton
                  icon="cancel"
                  className="users-secondary-button"
                  type="button"
                  onClick={annulerModification}
                  disabled={envoi}
                >
                  Annuler
                </IconActionButton>
              )}

              <IconActionButton
                icon={editingId ? 'save' : 'create'}
                className="users-primary-button"
                type="submit"
                disabled={
                  envoi ||
                  chargement ||
                  chargementServices ||
                  chargementManagers ||
                  (form.roleCode === 'DEMANDEUR' &&
                    !managerSelectionValide)
                }
              >
                {envoi
                  ? 'Enregistrement…'
                  : editingId
                    ? 'Enregistrer les modifications'
                    : 'Créer l’utilisateur'}
              </IconActionButton>
            </div>
          </form>
        </section>

        {/* LISTE DES UTILISATEURS */}

        <section
          className="utilisateur-list-section"
          aria-labelledby="users-list-title"
        >
          <div className="users-list-heading">
            <div>
              <h3 id="users-list-title">
                Liste des utilisateurs
              </h3>

              <p>
                {utilisateurs.length} compte
                {utilisateurs.length > 1 ? 's' : ''} au total
              </p>
            </div>
          </div>

          {/* RECHERCHE ET FILTRES */}

          <div className="users-list-controls">

            <label className="users-search">
              <span className="sr-only">
                Rechercher un utilisateur
              </span>

              <div className="supplier-search-box">
                <span className="supplier-search-icon">⌕</span>

                <input
                  type="text"
                  placeholder="Nom, matricule ou e-mail…"
                  value={recherche}
                  onChange={reinitialiserFiltres(setRecherche)}
                />
              </div>
            </label>

            {/* FILTRE PAR RÔLE */}

            <label
              className="sr-only"
              htmlFor="users-role-filter"
            >
              Filtrer par rôle
            </label>

            <CustomSelect
              id="users-role-filter"
              name="filtreRole"
              value={filtreRole}
              onChange={reinitialiserFiltres(setFiltreRole)}
              options={[
                {
                  value: '',
                  label: 'Tous les rôles',
                },
                ...optionsRolesFiltre,
              ]}
              placeholder="Tous les rôles"
            />

            {/* FILTRE PAR STATUT */}

            <label
              className="sr-only"
              htmlFor="users-status-filter"
            >
              Filtrer par statut
            </label>

            <CustomSelect
              id="users-status-filter"
              name="filtreStatut"
              value={filtreStatut}
              onChange={reinitialiserFiltres(setFiltreStatut)}
              options={optionsStatuts}
              placeholder="Tous les statuts"
            />

          </div>

          {/* ÉTATS DE CHARGEMENT ET RÉSULTATS */}

          {chargement ? (
            <p className="users-empty-state" role="status">
              Chargement des utilisateurs…
            </p>
          ) : chargementErreur && utilisateurs.length === 0 ? (
            <p className="users-empty-state" role="alert">
              Impossible de charger les utilisateurs. Consultez la notification.
            </p>
          ) : utilisateurs.length === 0 ? (
            <p className="users-empty-state">
              Aucun utilisateur n’est encore enregistré.
            </p>
          ) : utilisateursFiltres.length === 0 ? (
            <p className="users-empty-state">
              Aucun résultat ne correspond à votre recherche ou à vos filtres.
            </p>
          ) : (
            <>
              <div className="users-mobile-list" role="list" aria-label="Utilisateurs">
                {utilisateursPage.map((user) => {
                  const role = getRoleCode(user.roleCode || user.role) || user.roleLibelle || 'Non défini';
                  const service = services.find((item) => String(item.id) === String(user.service));
                  const eligibilite = eligibiliteSuppression[user.matricule || user.id];
                  return (
                    <article className="users-mobile-card" role="listitem" key={`mobile-${user.matricule || user.id}`}>
                      <div className="users-mobile-card-heading">
                        <div className="users-identity">
                          <span className="users-avatar" aria-hidden="true">{initials(user)}</span>
                          <span className="users-identity-copy">
                            <strong>{user.prenom} {user.nom}</strong>
                            <span>{user.email}</span>
                          </span>
                        </div>
                        <span className={`users-status-badge ${user.actif ? 'users-status-active' : 'users-status-inactive'}`}>
                          <span aria-hidden="true" />{user.actif ? 'Actif' : 'Inactif'}
                        </span>
                      </div>
                      <dl className="users-mobile-details">
                        <div><dt>Matricule</dt><dd>{user.matricule || user.id}</dd></div>
                        <div><dt>Service</dt><dd>{user.serviceNom || service?.nom || user.service || 'Aucun'}</dd></div>
                        <div><dt>Rôle</dt><dd><span className={`users-role-badge users-role-${String(role).toLowerCase()}`}>{role}</span></dd></div>
                      </dl>
                      <div className="users-row-actions">
                        <ActionIconButton
                          icon="edit"
                          label={`Modifier l'utilisateur ${user.prenom} ${user.nom}`}
                          className="users-edit-button"
                          onClick={() => commencerModification(user)}
                          disabled={envoi}
                        />
                        {user.actif ? (
                          <ActionIconButton
                            icon="disable"
                            label={`Désactiver l'utilisateur ${user.prenom} ${user.nom}`}
                            className="users-disable-button"
                            onClick={() => desactiver(user)}
                            disabled={envoi}
                          />
                        ) : (
                          <ActionIconButton
                            icon="enable"
                            label={`Réactiver l'utilisateur ${user.prenom} ${user.nom}`}
                            className="users-enable-button"
                            onClick={() => reactiver(user)}
                            disabled={envoi}
                          />
                        )}
                        {eligibilite?.autorisee === true ? (
                          <ActionIconButton
                            icon="delete"
                            label={`Supprimer définitivement l'utilisateur ${user.prenom} ${user.nom}`}
                            className="users-permanent-delete-button"
                            onClick={() => supprimerDefinitivement(user)}
                            disabled={envoi}
                          />
                        ) : eligibilite?.erreur ? (
                          <span
                            className="users-deletion-feedback users-deletion-feedback-error"
                            role="status"
                            title={eligibilite.erreur}
                          >
                            Vérification impossible
                          </span>
                        ) : eligibilite && !eligibilite.autorisee ? (
                          <span
                            className="users-deletion-feedback"
                            title={eligibilite.raison || 'La suppression définitive n’est pas autorisée.'}
                          >
                            Non éligible
                          </span>
                        ) : null}
                      </div>
                    </article>
                  );
                })}
              </div>
              <div className="table-responsive">
                <table>
                  <thead>
                    <tr>
                      <th>Utilisateur</th>
                      <th>Matricule</th>
                      <th>Service</th>
                      <th>Rôle</th>
                      <th>Statut</th>
                      <th>Actions</th>
                    </tr>
                  </thead>

                  <tbody>
                    {utilisateursPage.map((user) => {
                      const role =
                        getRoleCode(user.roleCode || user.role) ||
                        user.roleLibelle ||
                        'Non défini';

                      const service = services.find(
                        (item) =>
                          String(item.id) === String(user.service)
                      );
                      const eligibilite = eligibiliteSuppression[user.matricule || user.id];

                      return (
                        <tr key={user.matricule || user.id}>
                          <td>
                            <div className="users-identity">
                              <span
                                className="users-avatar"
                                aria-hidden="true"
                              >
                                {initials(user)}
                              </span>

                              <span className="users-identity-copy">
                                <strong>
                                  {user.prenom} {user.nom}
                                </strong>

                                <span>{user.email}</span>
                              </span>
                            </div>
                          </td>

                          <td>
                            {user.matricule || user.id}
                          </td>

                          <td>
                            {user.serviceNom ||
                              service?.nom ||
                              user.service ||
                              'Aucun'}
                          </td>

                          <td>
                            <span
                              className={`users-role-badge users-role-${String(role).toLowerCase()}`}
                            >
                              {role}
                            </span>
                          </td>

                          <td>
                            <span
                              className={`users-status-badge ${
                                user.actif
                                  ? 'users-status-active'
                                  : 'users-status-inactive'
                              }`}
                            >
                              <span aria-hidden="true" />

                              {user.actif ? 'Actif' : 'Inactif'}
                            </span>
                          </td>

                          <td className="users-row-actions">
                            <ActionIconButton
                              icon="edit"
                              label={`Modifier l'utilisateur ${user.prenom} ${user.nom}`}
                              className="users-edit-button"
                              onClick={() => commencerModification(user)}
                              disabled={envoi}
                            />

                            {user.actif ? (
                              <ActionIconButton
                                icon="disable"
                                label={`Désactiver l'utilisateur ${user.prenom} ${user.nom}`}
                                className="users-disable-button"
                                onClick={() => desactiver(user)}
                                disabled={envoi}
                              />
                            ) : (
                              <ActionIconButton
                                icon="enable"
                                label={`Réactiver l'utilisateur ${user.prenom} ${user.nom}`}
                                className="users-enable-button"
                                onClick={() => reactiver(user)}
                                disabled={envoi}
                              />
                            )}
                            {eligibilite?.autorisee === true ? (
                              <ActionIconButton
                                icon="delete"
                                label={`Supprimer définitivement l'utilisateur ${user.prenom} ${user.nom}`}
                                className="users-permanent-delete-button"
                                onClick={() => supprimerDefinitivement(user)}
                                disabled={envoi}
                              />
                            ) : eligibilite?.erreur ? (
                              <span
                                className="users-deletion-feedback users-deletion-feedback-error"
                                role="status"
                                title={eligibilite.erreur}
                              >
                                Vérification impossible
                              </span>
                            ) : eligibilite && !eligibilite.autorisee ? (
                              <span
                                className="users-deletion-feedback"
                                title={eligibilite.raison || 'La suppression définitive n’est pas autorisée.'}
                              >
                                Non éligible
                              </span>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* PAGINATION */}

              <div className="users-pagination">
                <span>
                  {(pageCourante - 1) * TAILLE_PAGE + 1}
                  –
                  {Math.min(
                    pageCourante * TAILLE_PAGE,
                    utilisateursFiltres.length
                  )}{' '}
                  sur {utilisateursFiltres.length} résultat
                  {utilisateursFiltres.length > 1 ? 's' : ''}
                </span>

                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setPage((current) => Math.max(1, current - 1))
                    }
                    disabled={pageCourante === 1}
                    aria-label="Page précédente"
                    title="Page précédente"
                  >
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>

                  <span>
                    Page {pageCourante} sur {pagesTotal}
                  </span>

                  <button
                    type="button"
                    onClick={() =>
                      setPage((current) =>
                        Math.min(pagesTotal, current + 1)
                      )
                    }
                    disabled={pageCourante === pagesTotal}
                    aria-label="Page suivante"
                    title="Page suivante"
                  >
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
