PPTBuddy Translator  (English PDF -> Bangla PDF, layout preserved, offline)

SETUP
  Windows : double-click run_windows.bat   (needs 64-bit Python 3.9+)
  Linux/Mac: ./run_linux_mac.sh
  The first run installs libraries and downloads the model (~211 MB) and the
  Bangla font. After that it works offline.

USE
  Double-click the runner and pick a PDF, or:
    python pptbuddy_translate.py file.pdf          normal (beam 2)
    python pptbuddy_translate.py file.pdf --fast   faster, slightly lower quality
    python pptbuddy_translate.py file.pdf --credits
  Output: PPTBUDDY_<file>.pdf  and  PPTBUDDY_<file>.map.json
  (map.json = original page -> translated page(s), for side-by-side view).

GLOSSARY
  glossary.csv (English,Bangla per line). If it sits next to the PDF or the
  script it overrides the built-in list. Terms here were written for this
  project; add credit for any third-party terms you add (see NOTICE.txt).

NOT TESTED HERE: the real translation model run (no internet in the build
environment). The layout/PDF stage was tested on a 66-page slide PDF.
