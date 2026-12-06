---
'@inkeep/open-knowledge': patch
'@inkeep/open-knowledge-app': patch
---

Excalidraw boards no longer corrupt or lose elements when two edits reach the server at the same time, such as adding an image while the board is open in another window: each save now changes only the lines that differ.
