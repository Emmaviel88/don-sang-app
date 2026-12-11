import { Component, effect, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { SupabaseService } from '../../services/supabase';
import { CollecteSelectionService, CollecteSelectionnee } from '../../services/collecte-selection';
import { DonneurSelectionService, DonneurSelectionne } from '../../services/donneur-selection';
import { SessionService } from '../../services/session';
import { ExportDonneursExcelService } from '../../services/export-donneurs-excel';
import { DeselectionHorsTableauDirective } from '../../directives/deselection-hors-tableau.directive';

interface Collecte {
  IdCollecte: number;
  annee: number;
  NumCollecte: number;
  DateCollecte: string;
}

interface Don {
  IdDon: number;
  IdDonneur: number;
  annee: number;
  NumCollecte: number;
  DateDon: string;
  IdSourceDon: number;
}

@Component({
  selector: 'app-collectes',
  standalone: true,
  imports: [DatePipe, DeselectionHorsTableauDirective],
  templateUrl: './collectes.html',
  styleUrl: './collectes.css',
})
export class CollectesComponent {
  collectes = signal<Collecte[]>([]);
  annees = signal<number[]>([]);
  collecteSelectionnee = signal<CollecteSelectionnee | null>(null);
  donneurSelectionne = signal<DonneurSelectionne | null>(null);

  dons = signal<Don[]>([]);
  donsFiltres = signal<Don[]>([]);
  anneesDons = signal<number[]>([]);
  anneeFiltre = signal<number | 'Toutes'>('Toutes');

  nbDonsAvant2013 = signal(0);
  nbDonsApres2013 = signal(0);
  nbDonsTotal = signal(0);

  donSelectionne = signal<Don | null>(null);

  choixOuvert = signal(false);
  message = signal('');
  exportEnCours = signal(false);
  exportNouveauxEnCours = signal(false);
  exportPlasmaEnCours = signal(false);
  exportToutDonneursEnCours = signal(false);
  // Ajout pour gestion verrouillage bouton export liste vers Excel en fonction du rôle de session
  sessionRole: import('@angular/core').WritableSignal<string | undefined>;

  peutExporter(): boolean {
    const role = this.sessionRole();

    return role === 'SA' || role === 'Admin';
  }

  constructor(
    private supabase: SupabaseService,
    private selection: CollecteSelectionService,
    private donneurSelection: DonneurSelectionService,
    private session: SessionService,
    private exportExcel: ExportDonneursExcelService,
  ) {
    // Initialisation du signal pour le rôle de session
    this.sessionRole = signal(this.session.utilisateur()?.Role);

    this.collecteSelectionnee.set(this.selection.collecte());
    this.donneurSelectionne.set(this.donneurSelection.donneur());

    effect(() => {
      const donneur = this.donneurSelection.donneur();

      this.donneurSelectionne.set(donneur);
      this.anneeFiltre.set('Toutes');
      this.donSelectionne.set(null);

      if (donneur) {
        this.chargerDons(donneur.IdContact);
      } else {
        this.dons.set([]);
        this.donsFiltres.set([]);
        this.anneesDons.set([]);
        this.nbDonsAvant2013.set(0);
        this.nbDonsApres2013.set(0);
        this.nbDonsTotal.set(0);
      }
    });

    this.chargerCollectes();
  }

  async chargerCollectes(): Promise<void> {
    try {
      const collectes = await this.supabase.getCollectes();

      this.collectes.set(collectes);

      const annees = [...new Set(collectes.map((collecte) => collecte.annee))].sort(
        (a, b) => b - a,
      );

      this.annees.set(annees);

      const maintenant = new Date();

      const prochaines = collectes
        .filter((collecte) => new Date(collecte.DateCollecte) >= maintenant)
        .sort((a, b) => new Date(a.DateCollecte).getTime() - new Date(b.DateCollecte).getTime());

      if (prochaines.length > 0 && !this.selection.collecte()) {
        this.selectionnerCollecte(prochaines[0]);
      }
    } catch (error) {
      console.error('ERREUR CHARGEMENT COLLECTES :', error);
      this.message.set('Impossible de charger les collectes.');
    }
  }

  async exporterDonneursEligibles(): Promise<void> {
    const collecte = this.collecteSelectionnee();

    if (!collecte || this.exportEnCours()) {
      return;
    }

    this.exportEnCours.set(true);
    this.message.set('');

    try {
      await this.exportExcel.exporterDonneursEligibles(collecte);
    } catch (error) {
      console.error('ERREUR EXPORT DONNEURS :', error);
      this.message.set("Impossible d'exporter la liste des donneurs éligibles :" + error);
    } finally {
      this.exportEnCours.set(false);
    }
  }

  async exporterVolontairesPlasma(): Promise<void> {
    const collecte = this.collecteSelectionnee();

    if (!collecte || this.exportPlasmaEnCours()) {
      return;
    }

    this.exportPlasmaEnCours.set(true);
    this.message.set('');

    try {
      const nb = await this.exportExcel.exporterVolontairesPlasma(collecte);

      if (nb === 0) {
        this.message.set('Aucun volontaire au don de plasma trouvé.');
      }
    } catch (error) {
      console.error('ERREUR EXPORT VOLONTAIRES PLASMA :', error);
      this.message.set("Impossible d'exporter la liste des volontaires plasma : " + error);
    } finally {
      this.exportPlasmaEnCours.set(false);
    }
  }

  async exporterTousDonneursCollecte(): Promise<void> {
    const collecte = this.collecteSelectionnee();

    if (!collecte || this.exportToutDonneursEnCours()) {
      return;
    }

    this.exportToutDonneursEnCours.set(true);
    this.message.set('');

    try {
      const nb = await this.exportExcel.exporterDonneursDeLaCollecte(collecte);

      if (nb === 0) {
        this.message.set('Aucun donneur enregistré pour cette collecte.');
      }
    } catch (error) {
      console.error('ERREUR EXPORT DONNEURS COLLECTE :', error);
      this.message.set("Impossible d'exporter la liste des donneurs de la collecte : " + error);
    } finally {
      this.exportToutDonneursEnCours.set(false);
    }
  }

  async exporterNouveauxDonneurs(): Promise<void> {
    const collecte = this.collecteSelectionnee();

    if (!collecte || this.exportNouveauxEnCours()) {
      return;
    }

    this.exportNouveauxEnCours.set(true);
    this.message.set('');

    try {
      const nb = await this.exportExcel.exporterNouveauxDonneurs(collecte);

      if (nb === 0) {
        this.message.set('Aucun nouveau donneur pour cette collecte.');
      }
    } catch (error) {
      console.error('ERREUR EXPORT NOUVEAUX DONNEURS :', error);
      this.message.set("Impossible d'exporter la liste des nouveaux donneurs : " + error);
    } finally {
      this.exportNouveauxEnCours.set(false);
    }
  }

  async chargerDons(IdContact: number): Promise<void> {
    try {
      const dons = await this.supabase.getDons(IdContact);

      this.dons.set(dons);

      const donneur = this.donneurSelection.donneur();

      const nbAvant2013 = donneur?.NbDonsAvant2013 ?? 0;

      const nbApres2013 = dons.filter((don) => don.annee >= 2013).length;

      this.nbDonsAvant2013.set(nbAvant2013);
      this.nbDonsApres2013.set(nbApres2013);
      this.nbDonsTotal.set(nbAvant2013 + nbApres2013);

      const annees = [...new Set(dons.map((don) => don.annee))].sort((a, b) => b - a);

      this.anneesDons.set(annees);

      this.appliquerFiltreAnnee();
    } catch (error) {
      console.error('ERREUR CHARGEMENT DONS :', error);
      this.message.set('Impossible de charger les dons du donneur.');
      this.dons.set([]);
      this.donsFiltres.set([]);
      this.anneesDons.set([]);
      this.nbDonsAvant2013.set(0);
      this.nbDonsApres2013.set(0);
      this.nbDonsTotal.set(0);
    }
  }

  appliquerFiltreAnnee(): void {
    const filtre = this.anneeFiltre();

    if (filtre === 'Toutes') {
      this.donsFiltres.set(this.dons());
      return;
    }

    this.donsFiltres.set(this.dons().filter((don) => don.annee === filtre));
  }

  changerFiltreAnnee(valeur: string): void {
    if (valeur === 'Toutes') {
      this.anneeFiltre.set('Toutes');
    } else {
      this.anneeFiltre.set(Number(valeur));
    }

    this.donSelectionne.set(null);
    this.appliquerFiltreAnnee();
  }

  selectionnerDon(don: Don): void {
    this.donSelectionne.set(this.donSelectionne()?.IdDon === don.IdDon ? null : don);
  }

  deselectionnerDon(): void {
    this.donSelectionne.set(null);
  }

  ouvrirChoixCollecte(): void {
    this.choixOuvert.set(true);
  }

  fermerChoixCollecte(): void {
    this.choixOuvert.set(false);
  }

  getCollecte(annee: number, numero: number): Collecte | undefined {
    return this.collectes().find(
      (collecte) => collecte.annee === annee && collecte.NumCollecte === numero,
    );
  }

  selectionnerCollecte(collecte: Collecte): void {
    const selection: CollecteSelectionnee = {
      IdCollecte: collecte.IdCollecte,
      annee: collecte.annee,
      NumCollecte: collecte.NumCollecte,
      DateCollecte: collecte.DateCollecte,
    };

    this.selection.definirCollecte(selection);
    this.collecteSelectionnee.set(selection);
    this.choixOuvert.set(false);
  }

  collecteModifiable(): boolean {
    const collecte = this.collecteSelectionnee();

    if (!collecte) {
      return false;
    }

    const utilisateur = this.session.utilisateur();

    if (!utilisateur) {
      return false;
    }

    const dateCollecte = new Date(collecte.DateCollecte);
    const aujourdHui = new Date();

    dateCollecte.setHours(0, 0, 0, 0);
    aujourdHui.setHours(0, 0, 0, 0);

    // const moins3jours = new Date(aujourdHui);
    // moins3jours.setDate(moins3jours.getDate() - 3);

    // const plus3jours = new Date(aujourdHui);
    // plus3jours.setDate(plus3jours.getDate() + 3);

    /*
    if (dateCollecte < moins3jours || dateCollecte > plus3jours) {
      return false;
    }
    if (dateCollecte > aujourdHui) {
      return false;
    }
    */

    // Cas d'un User : ne peut saisir un don que le jour de la collecte
    if (utilisateur.Role === 'User') {
      if (dateCollecte.getTime() === aujourdHui.getTime()) {
        return true;
      }
    }
    // Cas d'un SA ou Admin : peut saisir un don dans une ancienne collecte ou celle du jour
    if (utilisateur.Role === 'SA' || utilisateur.Role === 'Admin') {
      if (dateCollecte <= aujourdHui) {
        return true;
      }
    }
    return false;

    //return utilisateur.Role === 'SA' || utilisateur.Role === 'Admin';
  }

  // Action exceptionnelle (Admin/SA) : enregistre un don même si le donneur n'est pas éligible
  peutForcerDon(): boolean {
    const role = this.session.utilisateur()?.Role;

    return (
      (role === 'SA' || role === 'Admin') &&
      !!this.donneurSelectionne() &&
      this.collecteModifiable()
    );
  }

  async forcerDon(): Promise<void> {
    if (!this.peutForcerDon()) {
      return;
    }

    await this.enregistrerDon(true);
  }

  async enregistrerDon(forcer = false): Promise<void> {
    const donneur = this.donneurSelectionne();
    const collecte = this.collecteSelectionnee();

    if (!donneur || !collecte) {
      return;
    }

    if (!donneur.eligible && !forcer) {
      return;
    }

    if (!this.collecteModifiable()) {
      return;
    }

    try {
      this.message.set('');

      const donsExistants = await this.supabase.getDons(donneur.IdContact);

      const dejaEnregistre = donsExistants.some(
        (don) => don.annee === collecte.annee && don.NumCollecte === collecte.NumCollecte,
      );

      if (dejaEnregistre) {
        this.message.set('Un don est déjà enregistré pour ce donneur dans cette collecte.');
        return;
      }

      await this.supabase.ajouterDon(
        donneur.IdContact,
        collecte.annee,
        collecte.NumCollecte,
        collecte.DateCollecte,
      );

      // À partir du 2e don enregistré, le donneur n'est plus primo-donneur.
      if (donsExistants.length > 0) {
        try {
          await this.supabase.reinitialiserPrimoDon(donneur.IdContact);
        } catch (error) {
          console.error('ERREUR REINITIALISATION PRIMO-DON :', error);
        }
      }

      await this.chargerDons(donneur.IdContact);

      this.donSelectionne.set(null);
    } catch (error) {
      console.error('ERREUR ENREGISTREMENT DON :', error);
      this.message.set('Impossible d’enregistrer le don.');
    }
  }

  // La suppression ne dépend pas de la collecte sélectionnée : rôle Admin/SA et don sélectionné
  peutSupprimerDon(): boolean {
    const role = this.session.utilisateur()?.Role;

    return (role === 'SA' || role === 'Admin') && !!this.donSelectionne();
  }

  async supprimerDon(): Promise<void> {
    const don = this.donSelectionne();
    const donneur = this.donneurSelectionne();

    if (!don || !donneur) {
      return;
    }

    if (!this.peutSupprimerDon()) {
      return;
    }

    try {
      this.message.set('');

      await this.supabase.supprimerDon(don.IdDon);

      await this.chargerDons(donneur.IdContact);

      this.donSelectionne.set(null);
    } catch (error) {
      console.error('ERREUR SUPPRESSION DON :', error);
      this.message.set('Impossible de supprimer le don.');
    }
  }
}
