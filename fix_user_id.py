import json

files = [
    r'e:\me\semester 5\innoAccess\project\InnoMVP\src\models\User.ts'
]

for file in files:
    with open(file, 'r', encoding='utf-8') as f:
        content = f.read()
    
    if '_id: { type: String }' not in content:
        content = content.replace('const UserSchema = new Schema<IUser>(', 'const UserSchema = new Schema<IUser>(\n    {\n        _id: { type: String },')
        with open(file, 'w', encoding='utf-8') as f:
            f.write(content)
        print('Updated User.ts')
