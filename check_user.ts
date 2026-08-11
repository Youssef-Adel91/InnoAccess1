import { connectDB } from './src/lib/db.ts';
import User from './src/models/User.ts';
import mongoose from 'mongoose';

async function check() {
    await connectDB();
    const user = await User.findOne();
    console.log('User _id type:', typeof user._id, 'value:', user._id);
    console.log('User _id is ObjectId?', user._id instanceof mongoose.Types.ObjectId);
    process.exit(0);
}
check();
