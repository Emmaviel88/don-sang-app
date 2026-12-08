import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { SupabaseService } from '../../services/supabase';
import { SessionService } from '../../services/session';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class LoginComponent {
  logins = signal<{ login: string; nomComplet: string }[]>([]);
  login = '';
  password = '';
  message = signal('');
  chargement = signal(false);
  motDePasseVisible = signal(false);

  // preventDefault évite que le champ perde le focus (et le clavier) pendant l'appui
  afficherMotDePasse(event: Event): void {
    event.preventDefault();
    this.motDePasseVisible.set(true);
  }

  masquerMotDePasse(): void {
    this.motDePasseVisible.set(false);
  }
  constructor(
    private supabase: SupabaseService,
    private session: SessionService,
    private router: Router,
  ) {
    this.message.set(this.session.messageDeconnexion());
    this.session.messageDeconnexion.set('');
    this.chargerLogins();
  }

  async chargerLogins() {
    try {
      const logins = await this.supabase.getLogins();
      this.logins.set(logins);
      console.log('LOGINS CHARGÉS :', logins);
    } catch (error) {
      console.error('ERREUR CHARGEMENT LOGINS :', error);
      this.message.set('Impossible de charger la liste des utilisateurs.');
    }
  }

  async seConnecter() {
    if (this.chargement()) {
      return;
    }

    this.message.set('');
    this.chargement.set(true);

    const email =
      this.login
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, '-') + '+dondusangletholy@gmail.com';

    const { error } = await this.supabase.client.auth.signInWithPassword({
      email: email,
      password: this.password,
    });

    if (error) {
      console.error('ERREUR SIGNIN :', error);
      this.chargement.set(false);
      this.message.set(`Nom d'utilisateur ou mot de passe incorrect.`);
      this.password = '';
      return;
    }

    const { data: userData, error: userError } =
      await this.supabase.client.rpc('get_mon_utilisateur');

    if (userError) {
      this.chargement.set(false);
      console.error('ERREUR T_USER :', userError);
      this.message.set('Impossible de récupérer les informations utilisateur.');
      return;
    }

    if (!userData || userData.length === 0) {
      this.chargement.set(false);
      this.message.set('Utilisateur non trouvé.');
      return;
    }

    const utilisateur = userData[0];

    if (utilisateur.Role !== 'SA') {
      let accesOuvert = false;
      try {
        accesOuvert = (await this.supabase.getEtatAcces()).ouvert;
      } catch (error) {
        console.error('ERREUR ÉTAT ACCÈS :', error);
      }

      if (!accesOuvert) {
        await this.supabase.client.auth.signOut();
        this.chargement.set(false);
        this.message.set("L'accès à l'application n'est pas ouvert. Contactez Francis.");
        this.password = '';
        return;
      }
    }

    const { error: cnxError } = await this.supabase.client.rpc('maj_derniere_cnx');
    if (cnxError) {
      console.error('ERREUR MAJ DerniereCnx :', cnxError);
    }

    console.log('UTILISATEUR CONNECTÉ :', utilisateur);

    this.session.definirUtilisateur({
      IdUser: utilisateur.IdUser,
      Login: utilisateur.Login,
      NomComplet: utilisateur.NomComplet ?? utilisateur.Login,
      Role: utilisateur.Role,
    });

    try {
      const nombreContacts = await this.supabase.testerLectureContacts();
      console.log('LECTURE t_Contacts RÉUSSIE :', nombreContacts, 'contacts');
    } catch (error) {
      console.error('ERREUR LECTURE t_Contacts :', error);
    }

    if (utilisateur.PwdChangeReq) {
      this.chargement.set(false);
      await this.router.navigate(['/changer-mot-de-passe']);
      return;
    }

    this.chargement.set(false);
    await this.router.navigate(['/coordonnees']);
  }
}
