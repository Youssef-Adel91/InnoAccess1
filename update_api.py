import re

with open('e:/me/semester 5/innoAccess/project/InnoMVP/src/app/api/trainer/finance/route.ts', 'r', encoding='utf-8') as f:
    content = f.read()

# Replace auth import
content = content.replace(
    "import { auth } from '@clerk/nextjs/server';",
    "import { currentUser } from '@clerk/nextjs/server';"
)

# Find the start of the GET function and inject the check
pattern = r"export async function GET\(\) \{\s*try \{"
replacement = """export async function GET() {
    try {
        const user = await currentUser();
        if (!user) {
            return NextResponse.json(
                { success: false, error: { message: 'Authentication required', code: 'UNAUTHORIZED' } },
                { status: 401 }
            );
        }

        const email = user.emailAddresses[0]?.emailAddress || '';
        const role = (user.publicMetadata?.role as string) || '';
        const isSuperAdmin = email === 'youssef.adel.shehata1@gmail.com';
        const allowedRoles = ['trainer', 'company', 'admin'];
        const normalizedRole = role.toLowerCase();

        if (!isSuperAdmin && !allowedRoles.includes(normalizedRole)) {
            console.log([RBAC_REJECTED] UserID:  | Role:  | Email: );
            return NextResponse.json(
                { success: false, error: { message: 'Trainers only', code: 'FORBIDDEN' } },
                { status: 403 }
            );
        }

        const userId = user.id;"""

new_content = re.sub(pattern, replacement, content)

# Remove the old auth() checks
old_auth_check_pattern = r"const \{\s*userId\s*\}\s*=\s*auth\(\);\s*if\s*\(!userId\)\s*\{[^}]+\s*\}\s*\s*\}\s*await connectDB\(\);"
replacement_connect = "await connectDB();"
new_content = re.sub(r"const \{\s*userId\s*\}\s*=\s*auth\(\);\s*if\s*\(!userId\)\s*\{[\s\S]*?\}\s*await connectDB\(\);", replacement_connect, new_content)

with open('e:/me/semester 5/innoAccess/project/InnoMVP/src/app/api/trainer/finance/route.ts', 'w', encoding='utf-8') as f:
    f.write(new_content)

print("route.ts updated")
