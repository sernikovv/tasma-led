# Taśma LED

Sterowanie taśmami LED przez Bluetooth prosto z przeglądarki: Chrome i Edge na Androidzie i komputerze, Bluefy na iPhonie.

## Co jest obsługiwane

Aplikacja rozpoznaje sterownik po nazwie i usługach Bluetooth. Gdy się pomyli, typ można wybrać ręcznie.
**Na prawdziwym sprzęcie sprawdzony jest tylko BJ_LED.** Pozostałe typy powstały na podstawie publicznych opisów protokołów.

| Rodzina | Marki, aplikacje i nazwy Bluetooth |
|---|---|
| BJ_LED | BojiaLed, MohuanLED |
| ELK / Lotus Lantern | ELK-BLEDOM, BLEDOB, BLEDDM, BULB, LAMPL, duoCo Strip, Merkury, Azumi, XSL, CLK, MHRS, HCW, LED Constellation |
| MELK | Magic Lantern, LotusLamp X, duoCo StripX, ThunderoBot |
| LED LAMP | LEDBLE, LEDDMX, LEDCAR, LEDSTAGE, LEDLIGHT, LEDSMART, LEDPHO, LEDSUN, LEDLIKE |
| Zengge | Magic Home, SurpLife, LEDnetWF, IOTBT, Ollny, Aurelux |
| Triones | HappyLighting, Magic Light, FluxBlue, QHM, Dream, LEDBlue, Tiburn |
| BanlanX i SP | SP105E, 107E, 108E, 110E, 511E, 542E, 601E, 602E, 608E, 611E, 613E, 614E, 616E, 617E, 620E, 621E, 623E, 624E, 630E–63AE, 641E–64AE, 65xE |
| Govee | Govee, ihoment, Minger (bez modeli z szyfrowaniem AES-GCM; w taśmach dłuższych niż 24 segmenty kolor zmienia się tylko w pierwszych 24) |
| KeepSmile | KS03, KS14, AlfoLive |
| DayBetter | P001, P00B, P010, P016, P019, P01A, P01B, P020, P026, P028, P02A, P02C, P031, P036, P044, P06C |
| iDeal LED | ISP-, IDL-, ULK- |
| Pozostałe | MR Star, FINDN, BLEDIM, LanQianTech, HiLighting, Hello Fairy, Lichaser, JACKYLED, X Rocker, DMRRBA, MiPow Playbulb, Philips Hue Bluetooth |

Nie da się obsłużyć taśm sterowanych tylko przez Wi-Fi (Tuya, WLED, LIFX, Twinkly), pilotem na podczerwień lub radio ani przez sieć Bluetooth Mesh:
przeglądarka nie ma do nich dostępu. Nie działają też Lepro, Nanoleaf, Tuya BLE i nowsze ELK z szyfrowaniem.

## Pliki

- `index.html`: interfejs i połączenie
- `drivers.js`: sterowniki, po jednym wpisie na rodzinę
- `protocol.js`: protokół BJ_LED, kolory, tryb muzyki
- testy: `node protocol.test.mjs && node drivers.test.mjs`

## Źródła protokołów

[led_union](https://github.com/chameleonbr/led_union), [lednetwf_ble](https://github.com/8none1/lednetwf_ble), [idealled](https://github.com/8none1/idealled),
[hilighting_homeassistant](https://github.com/8none1/hilighting_homeassistant), [elkbledom](https://github.com/dave-code-ruiz/elkbledom),
[uniled](https://github.com/monty68/uniled), [cheap-leds](https://github.com/nukemberg/cheap-leds), [cheshire](https://github.com/themooer1/cheshire),
[ha-govee-led-ble](https://github.com/teh-hippo/ha-govee-led-ble), [ble_led_control](https://github.com/trotsvitalya/ble_led_control),
[hello_fairy_ble](https://github.com/nzrutman/hello_fairy_ble), [sp110e](https://github.com/roslovets/sp110e),
[ble-led-protocols](https://github.com/rocciadura/ble-led-protocols), [ha-ks14-led](https://github.com/brandons8/ha-ks14-led),
[daybetter-leds](https://github.com/doudgeorges/daybetter-leds), [daybetter_ble](https://github.com/dtterastar/daybetter_ble),
[ha-findn-led-ble](https://github.com/hirotasoshu/ha-findn-led-ble), [lichaser_ble](https://github.com/jarauvi/lichaser_ble).
