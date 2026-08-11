import re

# Fix models/Course.ts
file = r'e:\me\semester 5\innoAccess\project\InnoMVP\src\models\Course.ts'
with open(file, 'r', encoding='utf-8') as f:
    content = f.read()

# Interface IVideo
content = content.replace("uploadedBy: Types.ObjectId;", "uploadedBy: string;")
# Interface ICourse
content = content.replace("trainerId: Types.ObjectId;", "trainerId: string;")
# VideoSchema uploadedBy
content = content.replace("uploadedBy: {\n        type: Schema.Types.ObjectId,\n        ref: 'User',", "uploadedBy: {\n        type: String,\n        ref: 'User',")

with open(file, 'w', encoding='utf-8') as f:
    f.write(content)

# Fix courseManagement.ts
file = r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\actions\courseManagement.ts'
with open(file, 'r', encoding='utf-8') as f:
    content = f.read()

content = content.replace("trainerId: new Types.ObjectId(userId),", "trainerId: userId,")
content = content.replace("uploadedBy: new Types.ObjectId(userId),", "uploadedBy: userId,")

with open(file, 'w', encoding='utf-8') as f:
    f.write(content)

# Fix bunnyUpload.ts
file = r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\actions\bunnyUpload.ts'
with open(file, 'r', encoding='utf-8') as f:
    content = f.read()

content = content.replace("uploadedBy: new Types.ObjectId(userId),", "uploadedBy: userId,")

with open(file, 'w', encoding='utf-8') as f:
    f.write(content)

print('Fixed ObjectId cast errors for string user IDs.')
