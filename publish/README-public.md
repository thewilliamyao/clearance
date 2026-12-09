# Clearance

**Play it: https://thewilliamyao.github.io/clearance/** (on a phone or a laptop; allow the camera)

The full source is on the [`source`](https://github.com/thewilliamyao/clearance/tree/source) branch; this branch (`main`) is only what GitHub Pages serves.

A game for a home-made digicam, prototyped as a web app. The camera faces out, the screen faces you, and the buttons are a SHUTTER, a 4-way control wheel with a round OK button in the middle, and SELECT. You are Recorder 3-17 of the Office of Civic Record. Each shift the Office hands you a work order, you walk around and photograph what it asks for, and the unit's recognition modules decide whether the photo counts. The requests escalate over seven shifts: colours and shapes, then objects, people, how people feel, what the model thinks of them, and finally you.

The picture starts as 40x30 blobs of ink and paper and gets clearer as your clearance rises: more pixels, more tones, up to 160x120 in 8 tones. It stays pixel art: never a normal camera picture, never colour.

![The same room at every grade the camera can earn](docs/ladder.png)

![The unit held sideways: the work order top left, the control wheel on the right](docs/unit.png)

## Privacy

Everything runs in your browser. The camera picture, your photos and the model's judgements stay on the device. Progress and photos are kept in the browser's storage; Settings ▸ ERASE EVERYTHING deletes them.

The one exception is opt-in. With Settings ▸ SHARE WITH THE INDEX turned on (it starts off), each photo you file on shift 5 goes to [the index](https://thewilliamyao.github.io/clearance/index/) as a 40×30 two-tone copy, the game's crudest grade, with the label you filed it under. Nothing else is sent: no photo, no sharper print, no location, nothing that identifies your device. Share only people who agreed to be photographed. You can withdraw a print you shared from the archive or from THE INDEX screen.

## The index

What Recorders filed on shift 5, from every unit that shares: https://thewilliamyao.github.io/clearance/index/, and THE INDEX on the camera's title screen and menu.

## Controls

| Unit | Phone | Keyboard |
|---|---|---|
| SHUTTER | the red button | Space |
| D-pad | the control wheel | arrows or WASD |
| OK | OK, in the middle of the wheel | Enter or Z |
| SELECT | the small ☰ key | Esc or Tab |

In the viewfinder the work order is a list in the top left corner. ▴ ▾ picks the request you're aiming at (a photo is judged only for that one), ◂ ▸ zooms once you've earned the lens, and SELECT opens the menu. For colours and shapes the unit shows live what it sees: a reading under the list, and a red outline around a shape it has found. When the quota is met the Office offers to end the shift. After each shift the Office deals three requisition cards (a sharper sensor, more tones, a zoom lens, more film, live tracking boxes, or something for the next shift only: a spare roll, overtime pay, a quota waiver) and you sign for one, if your merit covers it. A tap on the screen works on what's under your finger: a button, a request in the list, a menu row (tap once to highlight, again to choose); it never takes a photo. The unit is always sideways: on a phone held upright it is turned a quarter, so turn the phone to the left (with rotation lock on it stays that way). On a phone, Share ▸ Add to Home Screen gives you full screen; if you added it before Nov 25, remove it and add it again. Film is scarce: the FILM box shows what's left of the shift's film and flashes after each photo, white, or red once you're running short, and the Office warns at 2 frames and at the last one. Run out of film short of the quota and your unit is recalled: the game is over. Settings ▸ SCREEN shows the game as a greyscale or a black and white screen would.

## How it recognises things

| Module | What it does | Model | Download |
|---|---|---|---|
| CHROMA, FORM | colour, rectangles (edges and straight lines, like a document scanner), circles, triangles, symmetry, light | none (plain code) | 0 |
| INVENTORY | 80 kinds of object | EfficientDet-Lite0 int8 (MediaPipe) | 4.6 MB |
| CENSUS | faces, tracked live | BlazeFace (MediaPipe) | 0.2 MB |
| SENTIMENT | expressions and head turn | Face Landmarker, 52 blendshapes (MediaPipe) | 3.8 MB |
| INTENT | profiles: abstract ideas ("sadness", "someone who does not belong") | MobileCLIP-S0 image encoder (Apple), zero-shot against precomputed text embeddings (pairs of prompts, ranked against ordinary photos), plus image similarity | 15.7 MB |

Models download the first time a shift needs them. The LAB screen (on the title screen and in the menu) runs every module live on the camera and benchmarks them on your device.

## About

Made by William Yao. Prototype: it has been tested in desktop Chrome and phone emulation, not yet on many real phones.

This repository is the published copy of the game. It is updated from William's working folder by a publish script, so changes made here directly will be overwritten.

Third-party runtimes and models, and their licences, are listed in [NOTICES.md](NOTICES.md). MobileCLIP is under Apple's Machine Learning Research Model License (non-commercial research use only); the copy here is a modified, smaller build, described in NOTICES.md.
