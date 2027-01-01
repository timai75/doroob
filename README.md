# مسالك البر: خرائط البر السعودية

تطبيق ويب (PWA) للجوال والكمبيوتر: خريطة المملكة ومساراتها البرية، وبحث، وحساب مسارات داخل الجهاز، وملاحة صوتية، وتسجيل رحلات، وعمل كامل بلا شبكة. لا يحتاج خادماً برمجياً ولا مفاتيح API.

## التشغيل على جهازك
    node server.js      # ثم افتح http://localhost:8080

## النشر ليعمل على الجوال
ارفع محتويات مجلد `app/` إلى أي استضافة ملفات ثابتة تدعم **https** (مثل GitHub Pages أو Netlify أو Cloudflare Pages). تحديد الموقع والعمل بلا شبكة يشترطان https. ثم من متصفح الجوال: «إضافة إلى الشاشة الرئيسية»، ومن القائمة: «خرائط بلا شبكة».

## الملفات
- `app/js/router-worker.js` محرك الملاحة (A*) وأوزان السرعة لكل نوع سيارة وسطح.
- `app/js/app.js` الواجهة، `app/js/style.js` شكل الخريطة، `app/js/packs.js` قراءة الحزم.
- `app/packs/` بلاطات الخريطة والارتفاعات، `app/data/` شبكة الطرق وفهرس البحث.
- `data-build/` إعادة بناء البيانات بالترتيب: `fetch.sh`، `clip.py`، `dem.py`، `tiles_roads.py`، `tiles_area.py`، `poi.py`، `tiles.sh`، `graph.py`، `pack.py`. تحتاج `pip install overturemaps shapely pyarrow numpy pillow` وبرنامج tippecanoe 2.79 مبنياً في `data-build/raw/tippecanoe-2.79.0`. لتحديث البيانات غيّر رقم الإصدار في `extract.py` و`extract2.py`، ثم ارفع رقم `DATA` في `app/sw.js`.

## المصادر والتراخيص
الطرق والمعالم: © مساهمو OpenStreetMap (ODbL) وOverture Maps Foundation. الارتفاعات: Terrain Tiles (Mapzen/AWS). اختياري عند الاتصال: صور Esri World Imagery وطقس Open-Meteo، وراجع شروط كل منهما قبل الاستخدام التجاري. المكتبات: MapLibre GL JS (BSD-3)، mapbox-gl-rtl-text (BSD-2)، Lucide (ISC)، خطوط Readex Pro وNoto Sans (OFL).
