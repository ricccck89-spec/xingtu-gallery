<div align="center">

<img src="DouK-Lite/web/icon-180.png" width="96" height="96" alt="Xingtu Gallery Logo">

# Xingtu Gallery (星图画廊)

**Windows ve macOS için %100 yerel, çok platformlu içerik üretici medya arşivi ve yapay zeka / medya çalışma tezgahı.**

<p>
  <a href="README.md">English</a> |
  <a href="README.zh-CN.md">简体中文</a> |
  <a href="README.zh-TW.md">繁體中文</a> |
  <a href="README.ja.md">日本語</a> |
  <a href="README.fr.md">Français</a> |
  <a href="README.ru.md">Русский</a> |
  <strong>Türkçe</strong>
</p>

<p>
  <a href="https://github.com/ricccck89-spec/xingtu-gallery/releases/latest"><img alt="GitHub Release" src="https://img.shields.io/github/v/release/ricccck89-spec/xingtu-gallery?color=e0a64b"></a>
  <img alt="Platform" src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS-blue">
  <img alt="Python" src="https://img.shields.io/badge/python-3.10%2B%20(3.12%20recommended)-brightgreen">
  <img alt="Architecture" src="https://img.shields.io/badge/frontend-Zero--Build%20Vanilla%20JS-orange">
  <img alt="Privacy" src="https://img.shields.io/badge/storage-100%25%20Yerel%20%C2%B7%20Bulutsuz-2ea44f">
  <a href="LICENSE"><img alt="License" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p>
  <a href="#features">Özellikler</a> ·
  <a href="#platforms">Platformlar</a> ·
  <a href="#quickstart">Hızlı Başlangıç</a> ·
  <a href="#shortcuts">Kısayollar</a> ·
  <a href="#architecture">Mimari</a> ·
  <a href="#faq">SSS</a>
</p>

</div>

---

**Xingtu Gallery** (bağımsız `DouK-Lite` çekirdeğiyle çalışır), yerel diskinizdeki klasörleri hızlı bir içerik üretici arşivine ve medya işleme stüdyosuna dönüştürür: **Douyin, Xiaohongshu (RED), Weibo, Instagram ve X (Twitter)** arşivleme ve tekilleştirme, iPhone Live Photo (`HEIC + MOV`) paketleme, kayıpsız kare yakalama ve zincirleme **ComfyUI** toplu işleme tezgahı bir arada sunulur.

<a id="features"></a>
## Temel Özellikler

- **Yerel Galeri ve Soy Ağacı Destekli Görüntüleyici**
  Harici veritabanı olmadan doğrudan diskten içerik üreticileri ve gönderi akışını tarar. Platform/medya türü filtreleme, arama, sıralama, çoklu seçim (`Ctrl` / `Shift`), sağ tık menüsü, HEIC önizleme, satır içi video kare çubuğu, ComfyUI öncesi/sonrası karşılaştırma (`B`) ve sistem çöp kutusuna güvenli silme sunar.
- **Birleşik Keşfet, Çok Platformlu Arama ve Kaldığı Yerden İndirme**
  Tarayıcı sekmeleri arasında geçiş yapmadan **Xiaohongshu, Douyin, Weibo, Instagram ve X** akışlarını, takip edilenleri ve profil önizlemelerini gezin. `xhslink.cn` kısa bağlantıları dahil gönderi veya profil URL'lerini ayrıştırın, çok biçimli çerezleri otomatik normalleştirin ve katı içerik tekilleştirme ile indirin.
- **Yerel Medya Araçları Tezgahı**
  - **Live Photos**: Yerel hareketli videoları tarayıp iPhone uyumlu `HEIC + MOV` çiftlerine dönüştürür (`LivePhotos/`).
  - **Video Kare Yakalama**: Videoları üreticiye göre listeler; otomatik FPS algılama, film şeridi önizleme, yön tuşlarıyla kare kare ilerleme, orijinal çözünürlükte PNG dışa aktarma (`截帧/`) ve tarayıcının çözemediği kodeklerde `ffmpeg` ile en net kare seçimi sağlar.
- **Bağımsız ComfyUI Zincirleme Toplu İşleme Tezgahı**
  Galeriden toplu seçim veya sürükle-bırak ile görselleri yerel ComfyUI (`127.0.0.1:8188`) hattına gönderin. Çoklu istem (multi-prompt) zinciri, canlı çıktı önizlemesi, alt galeri düzenlemesi, kaynak gönderi soy takibi, hazır adlandırma kuralları ve `config` / `localStorage` üzerinde kalıcı iş akışı JSON desteği sunar.

<a id="platforms"></a>
## Desteklenen Platformlar

| Platform | URL ve Profil Arşivi | Keşfet / Akışlar | Arama ve Önizleme | Tekilleştirme | Live Photo / HD Medya |
|---|:---:|:---:|:---:|:---:|:---:|
| **Douyin** | Tek gönderi ve tam arşiv | Takip akışı | Sayfalı önizleme | Platformlar arası | Orijinal video ve albümler |
| **Xiaohongshu** | Gönderi, `xhslink.cn` ve profil | Ana sayfa ve takipler | Arama ve `xsec_token` | İçerik özeti / ID | Live Photo ve HD görseller |
| **Weibo** | Gönderi ve profil (`via f2`) | Keşfet kanalları | Önizleme ve sayfalama | İçerik tekilleştirme | Weibo Live Photo ve HD video |
| **Instagram** | Gönderi, Reels ve profil | Explore / Reels | Kullanıcı arama ve sayfalama | İçerik tekilleştirme | En yüksek çözünürlük |
| **X (Twitter)** | Tweet, medya ve profil | Akışlar ve kanallar | Kullanıcı arama ve sayfalama | İçerik tekilleştirme | `:orig` orijinal medya |

<a id="quickstart"></a>
## Hızlı Başlangıç

Hazır paketleri [GitHub Releases](https://github.com/ricccck89-spec/xingtu-gallery/releases/latest) sayfasından indirebilirsiniz.

### Windows (Taşınabilir ZIP — Kurulumsuz)

1. [Releases](https://github.com/ricccck89-spec/xingtu-gallery/releases/latest) sayfasından `XingtuGallery-v2.0.0-win64.zip` dosyasını indirip açın (taşınabilir Python 3.12, bağımlılıklar, `ffmpeg` ve `exiftool` dahildir).
2. `DouK-Lite\星图画廊.vbs` (veya `DouK-Lite\scripts\启动.cmd`) dosyasına çift tıklayın.
3. Uygulama özel bir Chrome `--app` penceresinde açılır (Chrome yoksa varsayılan tarayıcıda açılır) ve pencere kapatıldığında yerel sunucu otomatik durur.

### macOS

1. Python 3.10+ (3.12 önerilir), `ffmpeg` ve `exiftool` araçlarını kurun:
   ```bash
   brew install python@3.12 ffmpeg exiftool
   ```
2. `XingtuGallery-v2.0.0-macos.zip` paketini indirin (veya depoyu klonlayın) ve bağımlılıkları yükleyin:
   ```bash
   cd XingtuGallery-v2.0.0/DouK-Lite
   python3.12 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   ```
   *(`WMI` ve `pywin32` gibi yalnızca Windows paketleri otomatik olarak atlanır.)*
3. `DouK-Lite/星图画廊.command` dosyasına çift tıklayın veya terminalden başlatıp durdurun:
   ```bash
   bash DouK-Lite/scripts/start_mac.sh
   bash DouK-Lite/scripts/stop_mac.sh
   ```

### İsteğe Bağlı: Yerel ComfyUI Bağlantısı

1. Yerel ComfyUI sunucunuzu başlatın (varsayılan adres: `http://127.0.0.1:8188`).
2. **ComfyUI** sekmesini açın (veya galeride toplu seçimi etkinleştirin), **API biçimindeki** iş akışı JSON dosyanızı yükleyin (otomatik kalıcı olarak saklanır) ve çoklu istem toplu çalıştırmasını başlatın.

<a id="shortcuts"></a>
## Klavye Kısayolları

<details>
<summary>Görüntüleyici ve Video Kare Yakalama kısayollarını göster</summary>

| Bağlam | Tuş | İşlev |
|---|---|---|
| Galeri / Üretici Izgarası | `Ctrl` / `Shift` + Tık | Toplu işlem veya ComfyUI için çoklu seçim |
| Görsel Görüntüleyici | `←` / `→` | Önceki / Sonraki öğe |
| Görsel Görüntüleyici (ComfyUI çifti) | `B` | Öncesi / Sonrası karşılaştırmasını aç/kapat |
| Video Oynatıcı ve Kare Aracı | `Space` | Oynat / Duraklat |
| Video Oynatıcı ve Kare Aracı | `←` / `→` | `1` kare geri / ileri |
| Video Oynatıcı ve Kare Aracı | `Shift + ←/→` veya `J` / `L` | `1` saniye geri / ileri |
| Video Oynatıcı ve Kare Aracı | `Home` / `End` | Başa / Sona atla |
| Video Oynatıcı ve Kare Aracı | `S` veya `Enter` | Orijinal çözünürlükte PNG kare dışa aktar |
| Video Oynatıcı ve Kare Aracı | `C` | Geçerli kareyi panoya kopyala |

</details>

<a id="architecture"></a>
## Mimari ve Dizin Düzeni

```text
启动.cmd / start_mac.sh
  ├─ 127.0.0.1:8765 durumunu denetle (logs/server.build ile web/build.txt karşılaştırması)
  ├─ Çalışmıyorsa veya sürüm güncellendiyse → python -u server.py > logs/server.log
  └─ Chrome --app=http://127.0.0.1:8765/ başlat (yoksa varsayılan tarayıcı)
```

<details>
<summary>Arka Uç Modül Haritası (DouK-Lite/)</summary>

| Yol | Görev |
|---|---|
| `server.py` & `douk_lite/http_server.py` | Giriş noktası, `ThreadingHTTPServer` yerel API ve SSE nabız ile otomatik kapanma |
| `douk_lite/douk_api.py` | Douyin ayrıştırıcı (`f2`), tarih penceresi + imleç sayfalama ve artımlı önbellek |
| `douk_lite/xhs_api.py` | Xiaohongshu önerileri, `xhslink.cn` kısa bağlantıları, profiller ve Live Photo |
| `douk_lite/weibo_api.py` | Weibo gönderi/profil ayrıştırıcı (`f2`), kanallar ve takip akışı |
| `douk_lite/ig_api.py` | Instagram profil/akış ayrıştırıcı, en yüksek kalite seçimi ve kullanıcı arama |
| `douk_lite/x_api.py` | X (Twitter) dinamik GraphQL işlemi çözümleme ve `:orig` medya indirme |
| `douk_lite/downloader.py` & `dedup.py` | Eşzamanlı `.part` indirici, dosya başlığından tür algılama ve tekilleştirme |
| `douk_lite/gallery.py` & `media.py` | Disk tabanlı tarama, küçük resimler, kare yakalama, `HEIC+MOV` ve çöp kutusu |
| `douk_lite/comfy_batch.py` | ComfyUI toplu iş kuyruğu, çoklu istem zinciri ve canlı çıktı önizleme |
| `douk_lite/config.py` & `state.py` | Ayar kalıcılığı, dönüşümlü UTF-8 günlükleri ve görev durumu takibi |
| `web/` (`index.html`, `style.css`, `app.js`) | Derleme adımı gerektirmeyen saf web arayüzü ve `web/build.txt` işaretçisi |

</details>

<details>
<summary>Yerel Kayıt Klasör Yapısı</summary>

```text
<Kayıt Kökü>/
  ├─ UID<uid>_<TakmaAd>_发布作品/
  │    ├─ <Tarih Saat>-图集-<TakmaAd>-<Başlık>_1.jpeg   # Standart görseller
  │    ├─ 实况/                                       # Live Photo hareketli videoları (.mp4)
  │    ├─ 视频/                                       # Standart videolar (.mp4)
  │    └─ ComfyUI/                                    # ComfyUI toplu işleme çıktıları
  ├─ LivePhotos/                                      # iPhone çiftleri (.HEIC + .MOV)
  └─ 截帧/                                            # Kare yakalama çıktıları (.png / .jpg)
       └─ <Orijinal Üretici Klasörü>/
```

- Klasör şablonları (`{uid}`, `{nickname}`, `{sec_uid}`, `{date}`) ve alt klasör adları **Ayarlar** bölümünden özelleştirilebilir.

</details>

<details>
<summary>Geliştirme, Testler ve Mühendislik Notları</summary>

- **Çekirdek birim testlerini çalıştırma**:
  ```bash
  cd DouK-Lite
  python tests/test_core.py
  ```
- **Sunucu sürüm yenileme**: Python arka uç dosyalarını düzenledikten sonra `DouK-Lite/web/build.txt` değerini artırın; bir sonraki açılışta sunucu otomatik yeniden başlatılır.
- **Sihirli bayt tabanlı uzantı**: İndirmeler önce `.part` olarak yazılır, ardından dosya başlığı (`ftyp`, `FFD8FF`, `RIFF` vb.) incelenerek gerçek uzantı atanır.
- **Ek belgeler**: `docs/` dizinine bakın ([Denetim ve 2.0 Yol Haritası](docs/05-现状审计与2.0规划.md) dahil).

</details>

<a id="faq"></a>
## SSS ve Sorun Giderme

- **Çerezler tanınmıyor veya akışlar boş**: Ayarlar'a ham Cookie üstbilgi metni, Netscape biçimi veya tarayıcı JSON dışa aktarımını yapıştırabilirsiniz; sistem otomatik normalleştirir.
- **Kod değişiklikleri yansımadı**: `DouK-Lite/scripts/stop_mac.sh` (macOS) veya `DouK-Lite\scripts\停止.cmd` (Windows) ile durdurun ya da `DouK-Lite/web/build.txt` dosyasını güncelleyin.
- **ComfyUI kuyruğa eklenemiyor**: ComfyUI sunucusunun `http://127.0.0.1:8188` adresinde çalıştığını ve iş akışının **API biçiminde** dışa aktarıldığını doğrulayın.

---

## Gizlilik ve Sorumluluk Reddi

- Uygulama **%100 yerel** (`127.0.0.1:8765`) çalışır; telemetri veya harici veritabanı kullanılmaz.
- Çerezler ve yapılandırma yalnızca kullanıcının yerel diskinde saklanır.
- Yalnızca kişisel medya düzenleme ve yasal yedekleme amaçlıdır; kullanıcılar yürürlükteki yasalara ve platform kullanım koşullarına uymakla yükümlüdür.

## Lisans

[MIT Lisansı](LICENSE) altında yayınlanmıştır.
