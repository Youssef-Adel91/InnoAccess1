import re

with open('e:/me/semester 5/innoAccess/project/InnoMVP/src/app/actions/uploadCourseThumbnail.ts', 'r', encoding='utf-8') as f:
    content = f.read()

content = content.replace("import { getServerSession } from 'next-auth';", "import { auth } from '@clerk/nextjs/server';")
content = re.sub(r"const session = await getServerSession\(.*?\);", "const { userId } = auth();", content)
content = content.replace("if (!session || session.user.role !== 'trainer') {", "if (!userId) {")
content = content.replace("if (!session) {", "if (!userId) {")

with open('e:/me/semester 5/innoAccess/project/InnoMVP/src/app/actions/uploadCourseThumbnail.ts', 'w', encoding='utf-8') as f:
    f.write(content)
