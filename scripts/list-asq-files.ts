import 'dotenv/config';
import { S3Client, ListObjectsV2Command } from '@aws-sdk/client-s3';

async function main() {
  const s3 = new S3Client({
    region: process.env.AWS_REGION || 'us-east-1',
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
    },
  });

  const response = await s3.send(new ListObjectsV2Command({
    Bucket: process.env.AWS_S3_BUCKET!,
    Prefix: 'modulo-docs/ASQ',
  }));

  console.log('ASQ files in S3:');
  for (const obj of response.Contents || []) {
    console.log(`  ${obj.Key}`);
  }

  console.log('\nTotal:', (response.Contents || []).length);
}

main().catch(console.error);
