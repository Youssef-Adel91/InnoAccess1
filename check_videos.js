const mongoose = require('mongoose');

async function run() {
    await mongoose.connect('mongodb://localhost:27017/innoaccess');
    const courses = await mongoose.connection.collection('courses').find({'modules.videos.status': 'pending'}, {projection: {'title': 1, 'modules.videos.bunnyVideoId': 1, 'modules.videos.url': 1, 'modules.videos.videoType': 1}}).toArray();
    console.log(JSON.stringify(courses, null, 2));
    process.exit(0);
}
run();
