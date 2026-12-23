import { MongoBinary } from 'mongodb-memory-server';

// Runs once before all test files, with no timeout. The first run downloads the
// MongoDB binary (~600 MB); after that it comes from ~/.cache/mongodb-binaries.
export default async function globalSetup(): Promise<void> {
  await MongoBinary.getPath();
}
