import re

# Fix uploadCourseThumbnail.ts
file = r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\actions\uploadCourseThumbnail.ts'
with open(file, 'r', encoding='utf-8') as f:
    content = f.read()

content = content.replace("import { auth } from '@clerk/nextjs/server';", "import { currentUser } from '@clerk/nextjs/server';")
content = content.replace("const { userId, sessionClaims } = auth();\n        const role = sessionClaims?.publicMetadata?.role as string;\n\n        if (!userId || !['trainer', 'company', 'admin'].includes(role)) {", "const user = await currentUser();\n        const email = user?.emailAddresses[0]?.emailAddress || '';\n        const role = ((user?.publicMetadata?.role as string) || '').toLowerCase();\n        const isSuperAdmin = email === 'youssef.adel.shehata1@gmail.com';\n\n        if (!user || (!isSuperAdmin && !['trainer', 'company', 'admin'].includes(role))) {")

with open(file, 'w', encoding='utf-8') as f:
    f.write(content)


# Fix uploadTrainerCV.ts
file = r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\actions\uploadTrainerCV.ts'
with open(file, 'r', encoding='utf-8') as f:
    content = f.read()

content = content.replace("import { auth } from '@clerk/nextjs/server';", "import { currentUser } from '@clerk/nextjs/server';")
content = content.replace("const { userId, sessionClaims } = auth();\n        const role = sessionClaims?.publicMetadata?.role as string;\n\n        if (!userId || role !== 'user') {", "const user = await currentUser();\n        const email = user?.emailAddresses[0]?.emailAddress || '';\n        const role = ((user?.publicMetadata?.role as string) || '').toLowerCase();\n        const isSuperAdmin = email === 'youssef.adel.shehata1@gmail.com';\n\n        if (!user || (!isSuperAdmin && role !== 'user')) {")

with open(file, 'w', encoding='utf-8') as f:
    f.write(content)


# Fix bunnyUpload.ts
file = r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\actions\bunnyUpload.ts'
with open(file, 'r', encoding='utf-8') as f:
    content = f.read()

content = content.replace("import { auth } from '@clerk/nextjs/server';", "import { currentUser } from '@clerk/nextjs/server';")

# bunnyUpload block 1
content = content.replace("const { userId, sessionClaims } = auth();\n        const role = sessionClaims?.publicMetadata?.role as string;\n\n        // Only trainers and admins can upload videos\n        if (!userId || !['trainer', 'admin'].includes(role)) {", "const user = await currentUser();\n        const email = user?.emailAddresses[0]?.emailAddress || '';\n        const role = ((user?.publicMetadata?.role as string) || '').toLowerCase();\n        const isSuperAdmin = email === 'youssef.adel.shehata1@gmail.com';\n\n        // Only trainers and admins can upload videos\n        if (!user || (!isSuperAdmin && !['trainer', 'admin'].includes(role))) {")

# bunnyUpload block 2
content = content.replace("const { userId, sessionClaims } = auth();\n        const role = sessionClaims?.publicMetadata?.role as string;\n\n        if (!userId || !['trainer', 'admin'].includes(role)) {", "const user = await currentUser();\n        const email = user?.emailAddresses[0]?.emailAddress || '';\n        const role = ((user?.publicMetadata?.role as string) || '').toLowerCase();\n        const isSuperAdmin = email === 'youssef.adel.shehata1@gmail.com';\n        const userId = user?.id;\n\n        if (!user || (!isSuperAdmin && !['trainer', 'admin'].includes(role))) {")

# bunnyUpload block 3 (admin check)
content = content.replace("const { userId, sessionClaims } = auth();\n        const role = sessionClaims?.publicMetadata?.role as string;\n\n        if (!userId || role !== 'admin') {", "const user = await currentUser();\n        const email = user?.emailAddresses[0]?.emailAddress || '';\n        const role = ((user?.publicMetadata?.role as string) || '').toLowerCase();\n        const isSuperAdmin = email === 'youssef.adel.shehata1@gmail.com';\n\n        if (!user || (!isSuperAdmin && role !== 'admin')) {")

with open(file, 'w', encoding='utf-8') as f:
    f.write(content)

print('Fixed server actions to use currentUser and super-admin bypass')
