# Vesitracker

Vedenjuonnin seuranta. Selainappi ilman backendiä — data on laitteen omassa
`localStorage`-muistissa avaimella `vesitracker.v1`.

Julkaistu GitHub Pagesissa.

## Sivut

| Tiedosto | Osoite | Mikä |
|---|---|---|
| `index.html` | `/` | Etusivu: päivän tilanne, juoman lisäys, loki, viikkokaavio |
| `asetukset.html` | `/asetukset.html` | Tavoitteet, treenipäivä, varmuuskopio, historian poisto |
| `treeni.html` | `/treeni.html` | Merkitsee päivän treenipäiväksi ja ohjaa etusivulle |

## Rakenne

- `app.js` — jaettu ydin: jousimoottori, painalluspalaute, päivädatan luku ja kirjoitus
- `view.js` — etusivun näkymälogiikka
- `style.css` — kaikki tyylit, vaalea ja tumma tila
- `manifest.webmanifest` + `icon-*.png` — kotivalikon appi

`treeni.html` on tarkoituksella itsenäinen: se ei lataa jaettuja tiedostoja,
koska sen ainoa tehtävä on kirjoittaa yksi lippu ja siirtyä pois.

## Treenipäivä

Päivä merkitään treenipäiväksi automaattisesti, kun kirjaa PWO:n. Asetusten
kytkin ylikirjoittaa tämän, ja käsin tehty valinta lukitsee päivän — automatiikka
ei enää muuta sitä.

## Kehitys

Ei buildia. Avaa tiedostot suoraan, tai aja paikallinen palvelin:

    python3 -m http.server 8123

## Data

Historia on laitekohtaista. Asetuksista voi ladata koko historian JSON-tiedostoksi
ja palauttaa sen takaisin, jos selaimen muisti tyhjenee.
