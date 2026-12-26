"""Download the licensed source photos used in the bundled destination catalogue."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen, Request
import json
import re

root = Path(__file__).resolve().parents[1]
photos = {
    'bali': 'photo-1537996194471-e657df975ab4',
    'jaipur': 'photo-1599661046289-e31897846e41',
    'kyoto': 'photo-1493976040374-85c8e12f0c0e',
    'goa': 'photo-1512343879784-a960bf40e7f2',
    'paris': 'photo-1502602898657-3e91760cbb34',
    'swiss-alps': 'photo-1464822759023-fed622ff2c3b',
    'singapore': 'photo-1525625293386-3f8f99389edd',
}
def download(item):
    name, photo = item
    url = f'https://images.unsplash.com/{photo}?auto=format&fit=crop&w=1600&q=82&fm=jpg'
    data = urlopen(Request(url, headers={'User-Agent':'TripAI-asset-preparation/1.0'}), timeout=45).read()
    if data[:3] != b'\xff\xd8\xff':
        raise ValueError(f'{name} did not return a JPEG')
    (root / f'apps/web/public/images/{name}.jpg').write_bytes(data)
    print(f'{name}: {len(data)} bytes')
    return name, url

with ThreadPoolExecutor(max_workers=4) as executor:
    sources = dict(executor.map(download, photos.items()))
sources.update([download(('udaipur','photo-1695956353120-54ce5e91632b'))])
(root / 'docs/image-sources.json').write_text(json.dumps({'license':'https://unsplash.com/license','sources':sources,'udaipurSourcePage':'https://unsplash.com/photos/city-palace-on-lake-pichola-udaipur-t2x2R0ZpXpw'},indent=2))
for path in [root/'packages/shared/src/knowledge.ts',root/'apps/web/src/styles.css']:
    content = path.read_text(encoding='utf-8')
    for name, photo in photos.items():
        content = re.sub(r'https://images\.unsplash\.com/'+photo+r'\?[^\'\"\)\s]+',f'/images/{name}.jpg',content)
    if path.name == 'knowledge.ts':
        content = re.sub(r"(id: 'udaipur'.*?image: ')[^']+",r"\1/images/udaipur.jpg",content)
    path.write_text(content,encoding='utf-8')
