// Morning history: DynamoDB in AWS, a JSON file on a laptop.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as config from './config.js';

const RECENT_MORNINGS = 7;
const localFile = () => path.join(config.LOCAL_DATA_DIR, 'mornings.json');

let documentClient;
async function dynamo() {
  if (!documentClient) {
    const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
    const { DynamoDBDocumentClient } = await import('@aws-sdk/lib-dynamodb');
    const client = new DynamoDBClient({ region: config.AWS_REGION, credentials: await config.awsCredentials() });
    documentClient = DynamoDBDocumentClient.from(client, { marshallOptions: { removeUndefinedValues: true } });
  }
  return documentClient;
}

async function readLocal() {
  try {
    return JSON.parse(await readFile(localFile(), 'utf8'));
  } catch {
    return [];
  }
}

// Serialises local writes so two mornings saved at once don't overwrite each other.
let localWrite = Promise.resolve();

export async function saveMorning(morning) {
  if (config.TABLE_NAME) {
    const { PutCommand } = await import('@aws-sdk/lib-dynamodb');
    await (await dynamo()).send(new PutCommand({ TableName: config.TABLE_NAME, Item: morning }));
    return;
  }
  localWrite = localWrite.then(async () => {
    await mkdir(config.LOCAL_DATA_DIR, { recursive: true });
    const mornings = await readLocal();
    mornings.push(morning);
    await writeFile(localFile(), JSON.stringify(mornings, null, 1));
  });
  await localWrite;
}

export async function recentMornings(userId) {
  if (config.TABLE_NAME) {
    const { QueryCommand } = await import('@aws-sdk/lib-dynamodb');
    const result = await (await dynamo()).send(
      new QueryCommand({
        TableName: config.TABLE_NAME,
        KeyConditionExpression: 'userId = :user',
        ExpressionAttributeValues: { ':user': userId },
        ScanIndexForward: false,
        Limit: RECENT_MORNINGS,
      }),
    );
    return result.Items || [];
  }
  const mine = (await readLocal()).filter((morning) => morning.userId === userId);
  return mine.sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, RECENT_MORNINGS);
}

export const pastExcuses = (mornings) =>
  mornings.flatMap((morning) => (morning.excuses || []).map((excuse) => `${morning.startedAt.slice(0, 10)}: ${excuse}`)).slice(0, 8);

/** What the family said on recent mornings, so a new alarm doesn't sound like yesterday's. */
export const pastLines = (mornings) => mornings.flatMap((morning) => morning.lines || []).slice(0, 24);
