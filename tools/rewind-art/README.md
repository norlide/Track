# Images du rewind mensuel

Les décors des pages, les disques du calendrier et les icônes de mois sont rendus en 3D avec Blender 4.0 (Cycles), puis rangés dans l'app. Aucun chiffre n'est dans les images : Track les grave lui-même (`MonthlyRewindArt.kt`).

```sh
mkdir out
for page in bar kettle chrono wall disc; do blender -b --factory-startup -P scenes.py -- $page 192; done
for plates in 0 1 2 3 4 5; do blender -b --factory-startup -P months.py -- 96 1,2,3,4,5,6,7,8,9,10,11,12 $plates 400; done
python pack.py Roboto[wdth,wght].ttf
```

`scenes.py` affiche la position des faces à graver (`QUAD`, `FACE`, `DIAL`), à reporter dans `MonthlyRewindArt.kt` et `MonthlyRewindPages.kt` si une caméra change.

Track web (`web/src/assets/rewind`) reprend les mêmes images et la même police, à recopier si elles changent, plus quatre rendus de `web.py` : les décors en paysage pour ordinateur (`bar-wide`, `kettlebell-wide`, `pegboard-wide`, 1600 × 1000) et le disque en fonte (`plate`, 800 × 800). La position de leurs faces est dans `web/src/ui/rewindStory.ts`.

La police `res/font/rewind_display.ttf` est un extrait de [Roboto](https://github.com/googlefonts/roboto-classic) (étroite, très grasse, alphabet latin), sous licence [SIL OFL 1.1](https://openfontlicense.org).
