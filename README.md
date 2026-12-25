# MatchLive Foot — Application iPhone de Direct Terrain (Format 4:5 WhatsApp)

Application Web Progressive (PWA) conçue pour être utilisée **d'une seule main sur iPhone au bord d'un terrain de football** :

- **Chronomètre fiable** : Démarrer, mettre en pause, ajuster `-1m / +1m` ou l'heure exacte, basculer entre **Avant-match**, **1re mi-temps**, **Mi-temps**, **2e mi-temps** et **Fin du match**. Le chrono utilise l'horodatage système (`Date.now()`) : il reste exact même si vous verrouillez l'iPhone ou basculez dans WhatsApp !
- **Encodage rapide au bord du terrain** :
  - **But** (buteur, type de but, passeur décisif, incrémentation automatique du score)
  - **Carton jaune** & **Carton rouge**
  - **Remplacement** (entrant / sortant)
  - **But C.S.C.** (crédite automatiquement le but à l'équipe adverse)
  - **Penalty manqué**
  - **Annonce libre** (titre personnalisé + joueur + commentaire)
  - **Temps forts en 1 clic** : Coup d'envoi, Mi-temps, Fin du match & Score en direct (avec liste des buteurs).
- **Visuels 4:5 haute définition (`1080 × 1350 px`)** : Style *Broadcast TV / Stade* sombre et contrasté, éclairage dynamique aux couleurs des clubs, logos personnalisés (PNG transparents supportés) et commentaire intégré.
- **Partage direct WhatsApp iPhone** : Utilise la feuille de partage native iOS (`navigator.share`) pour envoyer l'image 4:5 et le texte d'accompagnement en 2 clics dans votre groupe WhatsApp.
- **Bibliothèque de clubs & effectifs** : Sauvegardez vos clubs (nom, sigle, couleur, logo, liste de joueurs) pour les recharger en 1 clic chaque week-end et sélectionner vos joueurs sans clavier pendant le match.

## Lancer en local sur votre Mac (pour tester)

```bash
cd /Users/anicetvercaigne/Desktop/MatchLiveFoot
python3 -m http.server 8080
```
Puis ouvrez `http://localhost:8080` dans votre navigateur.

## Installer sur votre iPhone (Recommandé — gratuit & HTTPS)

Sur iPhone, le partage direct de fichiers vers WhatsApp (`navigator.share`) et l'installation PWA hors-ligne nécessitent une adresse **HTTPS**.

Option la plus simple (30 secondes, gratuit) :
1. Allez sur [https://app.netlify.com/drop](https://app.netlify.com/drop) (ou utilisez GitHub Pages / Cloudflare Pages).
2. Glissez-déposez le dossier `MatchLiveFoot`.
3. Ouvrez le lien `https://...` dans **Safari sur votre iPhone**.
4. Touchez le bouton **Partager** (carré avec flèche vers le haut) → **« Sur l'écran d'accueil »**.

L'application apparaît alors comme une vraie app iPhone, fonctionne hors-ligne au bord du terrain et garde tous vos logos, effectifs et matchs en mémoire locale.
