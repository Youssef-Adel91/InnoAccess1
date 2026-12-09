import { NextResponse } from 'next/server';
import { getViewerWithRole } from '@/lib/viewer';
import { TRAINER_OR_COMPANY_ROLES } from '@/lib/roles';

/** POST /api/trainer/videos/upload — trainers, companies and admins only. */
export async function POST(req: Request) {
  try {
    const { viewer, allowed } = await getViewerWithRole(TRAINER_OR_COMPANY_ROLES);
    if (!allowed) {
      return NextResponse.json(
        { error: viewer ? 'Forbidden' : 'Unauthorized' },
        { status: viewer ? 403 : 401 }
      );
    }

    const formData = await req.formData();
    const file = formData.get('file') as File;
    const title = formData.get('title') as string || 'Untitled Video';

    if (!file) {
      return NextResponse.json({ error: 'No file provided' }, { status: 400 });
    }

    const libraryId = process.env.BUNNY_LIBRARY_ID;
    const apiKey = process.env.BUNNY_API_KEY;

    if (!libraryId || !apiKey) {
      return NextResponse.json(
        { error: 'Missing Bunny credentials in environment variables' },
        { status: 500 }
      );
    }

    // Step 1: Create Video Object in Bunny.net
    const createRes = await fetch(`https://video.bunnycdn.com/library/${libraryId}/videos`, {
      method: 'POST',
      headers: {
        'AccessKey': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title }),
    });

    if (!createRes.ok) {
      const errorText = await createRes.text();
      return NextResponse.json(
        { error: 'Failed to create video object', details: errorText },
        { status: 500 }
      );
    }

    const videoData = await createRes.json();
    const videoId = videoData.guid;

    // Step 2: Upload Video File binary data
    const fileBuffer = await file.arrayBuffer();

    const uploadRes = await fetch(`https://video.bunnycdn.com/library/${libraryId}/videos/${videoId}`, {
      method: 'PUT',
      headers: {
        'AccessKey': apiKey,
        'Content-Type': 'application/octet-stream',
      },
      body: fileBuffer,
    });

    if (!uploadRes.ok) {
      const uploadError = await uploadRes.text();
      return NextResponse.json(
        { error: 'Failed to upload video file', details: uploadError },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true, videoId });
  } catch (error: any) {
    console.error('Video upload error:', error);
    return NextResponse.json(
      { error: 'Internal Server Error', message: error.message },
      { status: 500 }
    );
  }
}
