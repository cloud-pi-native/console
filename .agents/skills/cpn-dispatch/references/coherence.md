# Doctrine de cohérence

Charge au besoin : la profondeur derrière le paragraphe « goal » du
corps. La décohérence est l'accumulation de modèles localement valides
mais mutuellement incompatibles, jusqu'à ce que le coût de changement
soit dominé par la traduction entre modèles.

- Force motrice : le taux de changement, jamais le temps ; un système
  figé garde son niveau de décohérence.
- Deuxième transition ouverte avant la première finie : charge de
  traduction combinatoire (A→B, A→C, B→C…).
- Porte de cohérence avant toute nouvelle compétence, module ou doc :
  1) un modèle existant possède-t-il ce concern ? non → procéder ;
  2) un propriétaire existe → compter la surface de traduction
     ajoutée ; un nouveau dialecte est refusé même à la demande
     humaine — énoncer le refus, proposer le pli (étendre le
     propriétaire) ou la scission (voisins disjoint par fichier) ;
  3) borne du point d'équilibre : quelques paradigmes dominants plus le
     jitter toléré ; au-delà, justification ADR dans l'unité.
- Cycle du doom : décohérer → nettoyage partiel → focus ailleurs →
  répéter. Le remède est de FINIR une recohérence, pas d'en rouvrir
  une.
