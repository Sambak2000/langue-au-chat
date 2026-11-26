# Langue au chat

Jeu de lettres sur les pays et capitales du monde, à jouer entre amis.

Chacun son tour, on ajoute une lettre. Celui qui complète un pays perd des points. Si tu penses que le mot est faux ou que le joueur suivant ne trouvera pas, tu dis « Je donne ma langue au chat ». Le joueur suivant doit alors citer un pays qui commence par ces lettres. S'il trouve, c'est toi qui perds les points. Sinon, c'est lui. Le dernier joueur qui n'est pas éliminé gagne. Chaque tour est chronométré (30 secondes par défaut, réglable) : si le temps est écoulé, le joueur perd les points. Chaque joueur a sa couleur, et chaque lettre posée prend la couleur de celui qui l'a jouée.

Trois façons de jouer :

- **En ligne** : chacun sur son téléphone, avec un code de partie.
- **Un téléphone** : on se passe le téléphone.
- **Solo** : un quiz pays et capitales, avec indices.

Le projet n'a **aucune dépendance npm** : uniquement Node.js 18 ou plus récent.

---

## Lancer le jeu sur ton ordinateur

```bash
npm start
```

Ouvre ensuite <http://localhost:3000>.

Pour tester à plusieurs sur le même Wi-Fi :

1. Trouve l'adresse IP locale de ton PC (`ipconfig` sous Windows, `ip a` sous Linux).
2. Sur chaque téléphone, ouvre `http://<ton-ip>:3000`.

Pour vérifier que le serveur marche (Node 22 ou plus) :

```bash
npm test
```

---

## Mettre le jeu en ligne gratuitement sur Render

### 1. Mettre le code sur GitHub

1. Crée un dépôt vide sur <https://github.com/new>, par exemple `langue-au-chat`.
2. Dans ce dossier, lance :

```bash
git init
git add .
git commit -m "Premier commit : jeu Langue au chat"
git branch -M main
git remote add origin https://github.com/<ton-pseudo>/langue-au-chat.git
git push -u origin main
```

### 2. Créer le service sur Render

1. Crée un compte sur <https://render.com> avec ton compte GitHub.
2. Clique sur **New +**, puis **Blueprint**.
3. Choisis ton dépôt `langue-au-chat`.

   Render lit le fichier `render.yaml` et crée le service tout seul : formule gratuite, commande `node server.js`, vérification de santé sur `/healthz`.
4. Valide, puis attends la fin du déploiement (une à deux minutes).

Ton jeu est en ligne à une adresse du type `https://langue-au-chat-xxxx.onrender.com`. Envoie-la à tes amis.

> **Sans Blueprint :** choisis plutôt **New + → Web Service**, puis remplis :
> - Runtime : `Node`
> - Build Command : `echo ok`
> - Start Command : `node server.js`
> - Instance Type : `Free`

### 3. Mettre à jour le jeu

Chaque `git push` sur `main` redéploie automatiquement le jeu.

### Ce qu'il faut savoir sur la formule gratuite

- **Mise en veille :** le service s'endort après 15 minutes sans visite.
- **Réveil :** la première visite après une mise en veille prend environ une minute. Ouvre la page un peu avant de jouer.
- **Pendant une partie :** les messages WebSocket comptent comme de l'activité, donc le serveur ne s'endort pas.
- **Quota :** 750 heures gratuites par mois, largement assez pour un seul service.

---

## Avec Docker (Railway, Fly.io, un VPS…)

```bash
docker build -t langue-au-chat .
docker run -p 3000:3000 langue-au-chat
```

L'image se base sur `node:22-alpine`, tourne avec un utilisateur non root et contient une vérification de santé.

---

## Comment ça marche

```mermaid
flowchart LR
  J1["Joueur 1 (hôte)"] -- "ses coups" --> S["Serveur Node.js<br/>WebSocket /ws<br/>+ arbitre (game.js)"]
  J2["Joueur 2"] -- "ses coups" --> S
  J3["Joueur 3"] -- "ses coups" --> S
  S -- "état de la partie" --> J1
  S -- "état de la partie" --> J2
  S -- "état de la partie" --> J3
```

- **Le serveur** (`server.js`) sert la page et relaie, pour chaque partie, la « présence » de chaque personne connectée : un petit objet JSON de 4 Ko au plus.
- **L'arbitre** (`game.js`) tourne sur le serveur. Il lit les coups des joueurs (lettre, langue au chat, proposition), applique les règles, gère le chrono de chaque tour, compte les points et publie l'état de la partie. La partie continue donc même si un joueur, hôte compris, ferme son écran.
- **L'hôte** est celui qui a créé la partie : il règle et lance la partie, et peut passer le tour d'un joueur absent. S'il s'en va, le premier joueur présent devient hôte ; il reprend ce rôle à son retour.
- **La liste des pays** (`public/game-data.js`) est partagée entre la page et le serveur.
- **Le protocole WebSocket** est écrit à la main dans `websocket.js` (RFC 6455) : poignée de main, trames, fragmentation, ping/pong, fermeture.
- **La reconnexion** est automatique. Un joueur qui recharge sa page retrouve sa place s'il revient avec le même pseudo. 

### Fichiers

| Fichier | Rôle |
|---|---|
| `server.js` | Serveur HTTP (page du jeu, `/healthz`) et relais des parties (`/ws`) |
| `game.js` | Arbitre des parties en ligne (règles, points, éliminations) |
| `public/game-data.js` | Liste des pays et capitales, partagée par la page et le serveur |
| `websocket.js` | Implémentation WebSocket sans dépendance |
| `public/index.html` | Le jeu (interface et règles) |
| `public/room-client.js` | Connexion temps réel côté navigateur, avec reconnexion |
| `test/smoke.js` | Test automatique du serveur |
| `render.yaml` | Déploiement en un clic sur Render |
| `Dockerfile` | Image Docker |
| `.github/workflows/test.yml` | Lance le test à chaque push (GitHub Actions) |

### Limites

- **Joueurs :** 8 au maximum par partie, et 16 personnes connectées en comptant les spectateurs.
- **Joueur absent :** quand c'est son tour, la partie l'attend ; l'hôte peut passer son tour.
- **Partie abandonnée :** une partie sans personne est supprimée après 30 minutes.
- **Redémarrage du serveur :** les parties sont gardées en mémoire, pas sur disque. Un redéploiement ou une mise en veille de Render efface les parties en cours : il faut en créer une nouvelle.
