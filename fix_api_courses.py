import re

file_path = r'e:\me\semester 5\innoAccess\project\InnoMVP\src\app\api\courses\route.ts'
with open(file_path, 'r', encoding='utf-8') as f:
    content = f.read()

# Add clerkClient import if not exists
if 'clerkClient' not in content:
    content = "import { clerkClient } from '@clerk/nextjs/server';\n" + content

# Function to inject Clerk users
clerk_injection_code = """
            const client = await clerkClient();
            const trainerIds = Array.from(new Set(courses.map((c: any) => c.trainerId).filter(Boolean)));
            const users = trainerIds.length > 0 ? await client.users.getUserList({ userId: trainerIds }) : { data: [] };
            const userMap = new Map(users.data.map(u => [u.id, { _id: u.id, name: (u.firstName && u.lastName) ? ${u.firstName}  : (u.firstName || 'Unknown Trainer'), email: u.emailAddresses[0]?.emailAddress || '' }]));
            courses.forEach((c: any) => {
                if (c.trainerId && typeof c.trainerId === 'string') {
                    c.trainerId = userMap.get(c.trainerId) || { _id: c.trainerId, name: 'Unknown Trainer', email: '' };
                }
            });
"""

# Replace first populate
content = content.replace(".populate('trainerId', 'name email profile')", "")
if 'courses.forEach' not in content:
    content = content.replace("const total = await Course.countDocuments(query);", clerk_injection_code + "\n            const total = await Course.countDocuments(query);")

with open(file_path, 'w', encoding='utf-8') as f:
    f.write(content)
print('Updated api/courses/route.ts')
