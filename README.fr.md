<div align="center">

<img src="DouK-Lite/web/icon-180.png" width="96" height="96" alt="Xingtu Gallery Logo">

# Xingtu Gallery (星图画廊)

**Médiathèque multi-plateformes et atelier de traitement IA / médias 100 % local pour Windows et macOS.**

<p>
  <a href="README.md">English</a> |
  <a href="README.zh-CN.md">简体中文</a> |
  <a href="README.zh-TW.md">繁體中文</a> |
  <a href="README.ja.md">日本語</a> |
  <strong>Français</strong> |
  <a href="README.ru.md">Русский</a> |
  <a href="README.tr.md">Türkçe</a>
</p>

<p>
  <a href="https://github.com/ricccck89-spec/xingtu-gallery/releases/latest"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/ricccck89-spec/xingtu-gallery?color=e0a64b"></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-blue">
  <img alt="Python" src="https://img.shields.io/badge/python-3.10%2B%20(3.12%20recommended)-brightgreen">
  <img alt="Architecture" src="https://img.shields.io/badge/frontend-Zero--Build%20Vanilla%20JS-orange">
  <img alt="Privacy" src="https://img.shields.io/badge/storage-100%25%20Local%20%C2%B7%20Zero%20Cloud-2ea44f">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p>
  <a href="#features">Fonctionnalités</a> ·
  <a href="#platforms">Plateformes</a> ·
  <a href="#quickstart">Démarrage rapide</a> ·
  <a href="#shortcuts">Raccourcis</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#faq">FAQ</a>
</p>

</div>

---

**Xingtu Gallery** (propulsé par le moteur autonome `DouK-Lite`) transforme un dossier local en une bibliothèque rapide et structurée de créateurs et en atelier de post-traitement — avec prise en charge de **Douyin, Xiaohongshu (RED), Weibo, Instagram et X (Twitter)**, empaquetage iPhone Live Photo (`HEIC + MOV`), capture vidéo image par image et atelier **ComfyUI** enchaîné.

<a id="features"></a>
## Fonctionnalités principales

- **Galerie locale & visionneuse avancée**
  Parcourez créateurs et publications directement depuis votre disque, sans base de données externe. Filtrage par plateforme ou type de média, recherche, tri, sélection multiple (`Ctrl` / `Shift`), menu contextuel, aperçu HEIC, lecture image par image intégrée, comparaison avant/après ComfyUI (`B`) et envoi sécurisé vers la corbeille système.
- **Découverte unifiée, recherche multi-plateformes & reprise sur incident**
  Explorez les flux **Xiaohongshu, Douyin, Weibo, Instagram et X** sans quitter l'application. Analysez un post ou un profil complet (y compris les liens courts `xhslink.cn`), normalisez automatiquement vos cookies multi-formats et téléchargez en incrémental avec déduplication stricte.
- **Atelier d'outils médias locaux**
  - **Live Photos** : détecte les vidéos animées locales et les convertit en paires `HEIC + MOV` compatibles iPhone (`LivePhotos/`).
  - **Capture vidéo image par image** : détection automatique des FPS, bande de miniatures, navigation image par image au clavier, export PNG en résolution native (`截帧/`) et extraction automatique de l'image la plus nette via `ffmpeg` si le navigateur ne décode pas le codec.
- **Atelier autonome ComfyUI en chaîne**
  Sélectionnez vos images depuis la galerie (mode sélection par lot ou glisser-déposer) et lancez des pipelines multi-prompts chaînés sur votre instance locale ComfyUI (`127.0.0.1:8188`). Inclut aperçu en direct, sous-galerie dédiée, traçabilité du post d'origine, préréglages de nommage et sauvegarde persistante des workflows JSON dans `config` / `localStorage`.

<a id="platforms"></a>
## Plateformes prises en charge

| Plateforme | Liens & archives créateur | Découverte / Flux | Recherche & aperçu | Déduplication | Live Photos / HD |
|---|:---:|:---:|:---:|:---:|:---:|
| **Douyin** | Post unique & archive complète | Fil des abonnements | Pagination complète | Inter-plateformes | Vidéo & albums natifs |
| **Xiaohongshu** | Notes, `xhslink.cn` & profils | Recommandations & suivis | Recherche & `xsec_token` | Par hachage / ID | Live Photos & images HD |
| **Weibo** | Posts & profils (`via f2`) | Chaînes découverte | Aperçu & pagination | Par contenu | Live Photos & vidéo HD |
| **Instagram** | Posts, Reels & profils | Explore / Reels | Recherche & pagination | Par contenu | Résolution maximale |
| **X (Twitter)** | Tweets, médias & profils | Flux & chaînes | Recherche & pagination | Par contenu | Médias `:orig` natifs |

<a id="quickstart"></a>
## Démarrage rapide

Des archives prêtes à l'emploi sont disponibles dans [GitHub Releases](https://github.com/ricccck89-spec/xingtu-gallery/releases/latest).

### Windows (Archive portable — prêt à l'emploi)

1. Téléchargez `XingtuGallery-v2.0.0-win64.zip` depuis [Releases](https://github.com/ricccck89-spec/xingtu-gallery/releases/latest) et décompressez-le (inclut Python 3.12 portable, les dépendances, `ffmpeg` et `exiftool`).
2. Double-cliquez sur `DouK-Lite\星图画廊.vbs` (ou `DouK-Lite\scripts\启动.cmd`).
3. L'application s'ouvre dans une fenêtre Chrome `--app` dédiée (ou navigateur par défaut) et arrête automatiquement le serveur local à la fermeture.

### macOS

1. Installez Python 3.10+ (3.12 recommandé), `ffmpeg` et `exiftool` :
   ```bash
   brew install python@3.12 ffmpeg exiftool
   ```
2. Téléchargez `XingtuGallery-v2.0.0-macos.zip` (ou clonez le dépôt) et installez les dépendances :
   ```bash
   cd XingtuGallery-v2.0.0/DouK-Lite
   python3.12 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   ```
   *(Les paquets propres à Windows comme `WMI` et `pywin32` sont ignorés automatiquement.)*
3. Double-cliquez sur `DouK-Lite/星图画廊.command`, ou lancez/arrêtez depuis le terminal :
   ```bash
   bash DouK-Lite/scripts/start_mac.sh
   bash DouK-Lite/scripts/stop_mac.sh
   ```

### Optionnel : connecter ComfyUI local

1. Démarrez votre serveur ComfyUI local (`http://127.0.0.1:8188`).
2. Ouvrez l'onglet **ComfyUI** (ou activez la sélection par lot dans la galerie), importez votre workflow JSON au **format API** (persisté automatiquement) et lancez vos traitements en chaîne.

<a id="shortcuts"></a>
## Raccourcis clavier

<details>
<summary>Afficher les raccourcis de la visionneuse et de la capture vidéo</summary>

| Contexte | Touche | Action |
|---|---|---|
| Galerie / Grille créateur | `Ctrl` / `Shift` + Clic | Sélection multiple pour lot ou envoi ComfyUI |
| Visionneuse d'images | `←` / `→` | Média précédent / suivant |
| Visionneuse (paire ComfyUI) | `B` | Basculer Avant / Après |
| Lecteur vidéo & Outils | `Espace` | Lecture / Pause |
| Lecteur vidéo & Outils | `←` / `→` | Avancer / reculer d'`1` image |
| Lecteur vidéo & Outils | `Shift + ←/→` ou `J` / `L` | Avancer / reculer d'`1` seconde |
| Lecteur vidéo & Outils | `Orig` (`Home`) / `Fin` (`End`) | Aller au début / à la fin |
| Lecteur vidéo & Outils | `S` ou `Entrée` | Exporter l'image PNG en résolution native |
| Lecteur vidéo & Outils | `C` | Copier l'image actuelle dans le presse-papiers |

</details>

<a id="architecture"></a>
## Architecture et stockage

```text
启动.cmd / start_mac.sh
  ├─ Vérifie 127.0.0.1:8765 (compare logs/server.build et web/build.txt)
  ├─ Démarre ou redémarre si version mise à jour → python -u server.py > logs/server.log
  └─ Ouvre Chrome --app=http://127.0.0.1:8765/ (ou navigateur par défaut)
```

<details>
<summary>Carte des modules backend (DouK-Lite/)</summary>

| Chemin | Rôle |
|---|---|
| `server.py` & `douk_lite/http_server.py` | Point d'entrée, API locale `ThreadingHTTPServer` et arrêt auto par heartbeat SSE |
| `douk_lite/douk_api.py` | Extracteur Douyin (`f2`), pagination par fenêtre/curseur et cache incrémental |
| `douk_lite/xhs_api.py` | Flux Xiaohongshu, liens courts `xhslink.cn`, profils et détection Live Photo |
| `douk_lite/weibo_api.py` | Extracteur Weibo (`f2`), chaînes découverte et abonnements |
| `douk_lite/ig_api.py` | Extracteur Instagram, sélection de la meilleure résolution et recherche utilisateurs |
| `douk_lite/x_api.py` | Résolution dynamique GraphQL X (Twitter) et téléchargement `:orig` |
| `douk_lite/downloader.py` & `dedup.py` | Téléchargeur parallèle `.part`, détection par en-tête binaire et déduplication |
| `douk_lite/gallery.py` & `media.py` | Indexation sur disque, miniatures, extraction vidéo, `HEIC+MOV` et corbeille |
| `douk_lite/comfy_batch.py` | File d'exécution ComfyUI multi-prompts en chaîne et aperçu en direct |
| `douk_lite/config.py` & `state.py` | Persistance des réglages, journaux UTF-8 rotatifs et suivi des tâches |
| `web/` (`index.html`, `style.css`, `app.js`) | Interface web native sans étape de compilation + marqueur `web/build.txt` |

</details>

<details>
<summary>Arborescence de sauvegarde locale</summary>

```text
<Racine de sauvegarde>/
  ├─ UID<uid>_<Pseudo>_发布作品/
  │    ├─ <Date Heure>-图集-<Pseudo>-<Titre>_1.jpeg   # Images standard
  │    ├─ 实况/                                       # Vidéos Live Photo (.mp4)
  │    ├─ 视频/                                       # Vidéos standard (.mp4)
  │    └─ ComfyUI/                                    # Sorties traitées par ComfyUI
  ├─ LivePhotos/                                      # Paires iPhone (.HEIC + .MOV)
  └─ 截帧/                                            # Captures vidéo (.png / .jpg)
       └─ <Dossier créateur d'origine>/
```

- Modèles de noms (`{uid}`, `{nickname}`, `{sec_uid}`, `{date}`) et sous-dossiers configurables dans **Paramètres**.

</details>

<details>
<summary>Tests, développement & notes techniques</summary>

- **Exécuter les tests unitaires** :
  ```bash
  cd DouK-Lite
  python tests/test_core.py
  ```
- **Rechargement serveur** : incrémentez `DouK-Lite/web/build.txt` après chaque modification Python pour déclencher un redémarrage automatique au lancement.
- **Extension selon signature binaire** : téléchargement temporaire en `.part`, puis inspection des octets magiques (`ftyp`, `FFD8FF`, `RIFF`, etc.) avant renommage final.
- **Documentation détaillée** : voir `docs/` (dont [Audit & feuille de route 2.0](docs/05-现状审计与2.0规划.md)).

</details>

<a id="faq"></a>
## FAQ & Dépannage

- **Cookie non reconnu ou flux vides** : collez une chaîne d'en-tête Cookie brute, un export Netscape ou un JSON de navigateur dans les paramètres ; la normalisation est automatique.
- **Les modifications backend ne sont pas chargées** : exécutez `DouK-Lite/scripts/stop_mac.sh` (macOS) ou `DouK-Lite\scripts\停止.cmd` (Windows), ou mettez à jour `DouK-Lite/web/build.txt`.
- **Échec de mise en file ComfyUI** : vérifiez que ComfyUI répond bien sur `http://127.0.0.1:8188` et que votre workflow est exporté au **format API**.

---

## Confidentialité & Avertissement

- Exécution **100 % locale** (`127.0.0.1:8765`), sans télémétrie ni base de données distante.
- Vos cookies et réglages restent strictement sur votre disque local.
- Destiné exclusivement à l'archivage personnel et à l'organisation de médias locaux, dans le respect des lois applicables et des conditions d'utilisation de chaque plateforme.

## Licence

Distribué sous licence [MIT](LICENSE).
