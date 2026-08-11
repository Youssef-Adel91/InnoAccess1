import re

with open('e:/me/semester 5/innoAccess/project/InnoMVP/src/app/actions/courseManagement.ts', 'r', encoding='utf-8') as f:
    content = f.read()

# Replace the auth import
content = content.replace(
    "import { auth } from '@clerk/nextjs/server';",
    "import { currentUser } from '@clerk/nextjs/server';\n\nasync function verifyTrainerAccess() {\n    const user = await currentUser();\n    if (!user) throw new Error('Unauthorized - you must be signed in');\n\n    const email = user.emailAddresses[0]?.emailAddress || '';\n    const role = (user.publicMetadata?.role as string) || '';\n    const isSuperAdmin = email === 'youssef.adel.shehata1@gmail.com';\n    const allowedRoles = ['trainer', 'company', 'admin'];\n    const normalizedRole = role.toLowerCase();\n\n    if (!isSuperAdmin && !allowedRoles.includes(normalizedRole)) {\n        console.log([RBAC_REJECTED] UserID:  | Role:  | Email: );\n        throw new Error('Unauthorized - insufficient permissions to manage courses');\n    }\n    return { userId: user.id };\n}"
)

# Replace the auth() checks
# The pattern is:
#         const { userId } = auth();
#         if (!userId) {
#             throw new Error('Unauthorized - ...');
#         }
pattern = r"const \{\s*userId\s*\}\s*=\s*auth\(\);\s*if\s*\(!userId\)\s*\{[^}]+\}"
replacement = "const { userId } = await verifyTrainerAccess();"

new_content = re.sub(pattern, replacement, content)

with open('e:/me/semester 5/innoAccess/project/InnoMVP/src/app/actions/courseManagement.ts', 'w', encoding='utf-8') as f:
    f.write(new_content)

print("courseManagement.ts updated")
