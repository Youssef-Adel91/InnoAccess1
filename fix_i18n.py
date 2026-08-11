import json

files = [
    r'e:\me\semester 5\innoAccess\project\InnoMVP\messages\en.json',
    r'e:\me\semester 5\innoAccess\project\InnoMVP\messages\ar.json'
]

translations = {
    'en': 'Finance Dashboard',
    'ar': '?????? ???????'
}

for i, file in enumerate(files):
    lang = 'en' if 'en.json' in file else 'ar'
    with open(file, 'r', encoding='utf-8') as f:
        data = json.load(f)
    
    data['Header']['nav']['trainerFinance'] = translations[lang]
    
    with open(file, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=4)

print('Added trainerFinance to i18n JSONs')
