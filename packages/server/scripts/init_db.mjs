import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';

dotenv.config({
  path: ['.env.local', '.env', 'packages/server/.env.local', 'packages/server/.env'],
});

const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017';
const dbName = process.env.MONGODB_DB_NAME || 'zevmap';

async function initDb() {
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(dbName);

  console.log(`🗄️  Initializing ZEVMAP MongoDB indexes on "${dbName}"...`);

  await db.collection('charger_models').createIndex({ modelCode: 1 }, { unique: true });
  await db.collection('charger_models').createIndex({ manufacturerEn: 1, maxSinglePortKw: -1 });
  await db.collection('charger_models').createIndex({ outputVoltageMaxV: -1 });

  await db.collection('charging_networks').createIndex({ networkCode: 1 }, { unique: true });

  await db.collection('charging_stations').createIndex({ externalSource: 1, externalSourceId: 1 }, { unique: true });
  await db.collection('charging_stations').createIndex({ location: '2dsphere' });
  await db.collection('charging_stations').createIndex({ prefectureCode: 1, roadCategory: 1 });
  await db.collection('charging_stations').createIndex({ maxOutputKwCached: -1 });

  await db.collection('polygon_zones').createIndex({ zoneCode: 1 }, { unique: true });

  await db.collection('ev_models').createIndex({ vehicleCode: 1 }, { unique: true });
  await db.collection('ev_models').createIndex({ manufacturerEn: 1, modelNameJa: 1 });

  await db
    .collection('vehicle_charger_compatibilities')
    .createIndex({ vehicleCode: 1, chargerModelCode: 1 }, { unique: true });

  await db.collection('charging_reports').createIndex({ stationId: 1, reportedAt: -1 });
  await db.collection('charging_reports').createIndex({ moderationStatus: 1, reportedAt: -1 });

  await db.collection('users').createIndex({ email: 1 }, { unique: true });
  await db.collection('users').createIndex({ lineUserId: 1 }, { unique: true, sparse: true });
  await db.collection('users').createIndex({ firebaseUid: 1 }, { unique: true, sparse: true });
  await db.collection('user_vehicles').createIndex({ userId: 1, isPrimary: -1 });
  await db.collection('user_charge_cards').createIndex({ userId: 1 });
  await db.collection('charging_logs').createIndex({ userId: 1, chargedAt: -1 });

  await db.collection('electricity_plans').createIndex({ planCode: 1 }, { unique: true });
  await db.collection('brokerage_leads').createIndex({ planCode: 1, createdAt: -1 });
  await db.collection('subsidy_programs').createIndex({ code: 1 }, { unique: true });

  await db.collection('community_posts').createIndex({ boardType: 1, createdAt: -1 });
  await db.collection('community_comments').createIndex({ postId: 1, createdAt: 1 });
  await db.collection('custom_form_schemas').createIndex({ target: 1, fieldKey: 1 }, { unique: true });

  console.log('✅ ZEVMAP MongoDB indexes initialized.');
  await client.close();
}

initDb().catch((err) => {
  console.error('❌ init_db failed:', err);
  process.exit(1);
});
