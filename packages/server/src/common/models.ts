import { ObjectId } from 'mongodb';

export type UserRole = 'user' | 'trusted' | 'admin';
export type SupportedLang = 'ja' | 'ko' | 'en' | 'zh';
export type UtilityRegion =
  | 'hokkaido'
  | 'tohoku'
  | 'tokyo'
  | 'chubu'
  | 'hokuriku'
  | 'kansai'
  | 'chugoku'
  | 'shikoku'
  | 'kyushu'
  | 'okinawa';

export type ChargingCategory = 'DC_FAST' | 'AC_NORMAL';
export type ConnectorStandard =
  | 'CHADEMO'
  | 'NACS'
  | 'J1772_TYPE1'
  | 'CCS1'
  | 'CCS2'
  | 'AC_OUTLET_200V';

export type ChargerArchitecture = 'INTEGRATED' | 'SEPARATED_DISPENSER' | 'BATTERY_BUFFERED';
export type PowerSharingMode =
  | 'NONE'
  | 'DYNAMIC_SHARED'
  | 'FIXED_SPLIT'
  | 'SPLIT_CABINET_DYNAMIC'
  | 'FIRST_COME_DYNAMIC';
export type CableCoolingType = 'AIR_COOLED' | 'AIR_COOLED_TEMP_MGMT' | 'LIQUID_COOLED' | 'UNKNOWN';
export type SpecConfidenceLevel =
  | 'OFFICIAL_CATALOG'
  | 'OPERATOR_DISCLOSURE'
  | 'OPERATOR_AND_FIELD'
  | 'ESTIMATED';
export type BillingModelType = 'PER_MINUTE' | 'PER_KWH' | 'HYBRID' | 'FLAT_PASS' | 'FREE';
export type RoadCategoryType =
  | 'HIGHWAY_SAPA'
  | 'GENERAL_ROAD'
  | 'COMMERCIAL_FACILITY'
  | 'DEALER'
  | 'ACCOMMODATION'
  | 'PUBLIC_FACILITY'
  | 'PARKING_LOT';
export type HighwayDirectionType = 'NONE' | 'UPBOUND' | 'DOWNBOUND' | 'INBOUND' | 'OUTBOUND' | 'BOTH';
export type ParkingFeeType = 'FREE' | 'CONDITIONAL_FREE' | 'PAID' | 'HIGHWAY_TOLL_ONLY' | 'UNKNOWN';
export type OperationalStatusType =
  | 'OPERATIONAL'
  | 'PARTIAL_OUTAGE'
  | 'OUT_OF_SERVICE'
  | 'UNDER_CONSTRUCTION'
  | 'DECOMMISSIONED';
export type PortRealtimeStatus = 'AVAILABLE' | 'CHARGING' | 'RESERVED' | 'FAULTED' | 'OFFLINE' | 'UNKNOWN';
export type CompatibilityStatusType =
  | 'COMPATIBLE'
  | 'LIMITED_OUTPUT'
  | 'KNOWN_ERROR'
  | 'INCOMPATIBLE'
  | 'RESOLVED_BY_SW_UPDATE'
  | 'RESOLVED';
export type ReportTypeEnum =
  | 'CHARGE_SUCCESS'
  | 'CHARGE_FAILURE'
  | 'MODEL_IDENTIFICATION'
  | 'OUTAGE_REPORT'
  | 'TARIFF_UPDATE';
export type ModerationStatusType = 'PENDING' | 'VERIFIED' | 'REJECTED';

export interface GeoPoint {
  type: 'Point';
  coordinates: [number, number]; // [lng, lat]
}

export interface ChargerModel {
  _id?: ObjectId;
  modelCode: string;
  manufacturerJa: string;
  manufacturerEn: string;
  seriesName: string;
  displayNameJa: string;
  displayNameKo: string;
  officialModelNumbers: string[];
  chargingCategory: ChargingCategory;
  connectorStandards: ConnectorStandard[];
  chademoProtocolRev: string | null;
  ocppVersions: string[];
  portCount: number;
  architectureType: ChargerArchitecture;
  totalSystemPowerKw: number;
  maxSinglePortKw: number;
  continuousSinglePortKw: number | null;
  simultaneousPerPortKw: number | null;
  outputVoltageMinV: number | null;
  outputVoltageMaxV: number | null;
  maxBoostCurrentA: number | null;
  continuousCurrentA: number | null;
  hasBoostMode: boolean;
  boostDurationMin: number | null;
  boostProfileJson: Record<string, any>;
  powerSharingMode: PowerSharingMode;
  powerSharingSpecJson: Record<string, any>;
  hasBuiltInBattery: boolean;
  batteryCapacityKwh: number | null;
  cableCoolingType: CableCoolingType;
  cableLengthM: number | null;
  maxSessionMinutes: number | null;
  inputPowerSpec: string | null;
  conversionEfficiencyPct: number | null;
  ipRating: string | null;
  minOperatingTempC: number | null;
  maxOperatingTempC: number | null;
  releaseYear: number | null;
  isDiscontinued: boolean;
  specConfidence: SpecConfidenceLevel;
  notesKo: string;
  sourceReference: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ChargingNetwork {
  _id?: ObjectId;
  networkCode: string;
  nameJa: string;
  nameKo: string;
  operatorCompanyJa: string;
  authMethods: string[];
  billingModel: BillingModelType;
  supportsEmpRoaming: boolean;
  tariffSummaryJson: Record<string, any>;
  officialUrl: string;
  tariffEffectiveFrom: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ChargerPort {
  portNumber: number;
  portLabel: string;
  powerCabinetGroup: string; // 'A' | 'B' | 'SHARED' | 'INDEPENDENT'
  connectorType: ConnectorStandard;
  portMaxKw: number;
  portContinuousKw: number | null;
  portVoltageMinV: number | null;
  portVoltageMaxV: number | null;
  portMaxCurrentA: number | null;
  portContinuousCurrentA: number | null;
  portBoostDurationMin: number | null;
  realtimeStatus: PortRealtimeStatus;
  statusUpdatedAt: Date | null;
}

export interface StationChargerUnit {
  unitId: string;
  chargerModelCode: string;
  networkCode: string;
  unitLabel: string;
  installedDate: string | null;
  firmwareOrUpgradeTag: string | null;
  overrideMaxKw: number | null;
  overrideVoltageMaxV: number | null;
  billingMode: BillingModelType;
  operationalStatus: OperationalStatusType;
  modelVerified: boolean;
  notesKo: string;
  ports: ChargerPort[];
}

export interface ChargingStation {
  _id?: ObjectId;
  externalSource: string;
  externalSourceId: string;
  zoneCode?: string;
  nameJa: string;
  nameKana?: string;
  nameKo: string;
  nameEn?: string;
  prefectureCode: string;
  municipalityJa: string;
  addressJa: string;
  postalCode?: string;
  location: GeoPoint;
  roadCategory: RoadCategoryType;
  highwayNameJa: string | null;
  highwayDirection: HighwayDirectionType;
  primaryNetworkCode: string;
  is24h: boolean;
  operatingHoursJson: Record<string, any>;
  parkingFeeType: ParkingFeeType;
  parkingNotesJa?: string;
  hasRoof: boolean;
  reservationSupported: boolean;
  phoneNumber?: string;
  customFieldsJson: Record<string, any>;
  maxOutputKwCached: number;
  fastPortCountCached: number;
  normalPortCountCached: number;
  supports1000vCached: boolean;
  supportsNacsCached: boolean;
  hasCompatWarningCached: boolean;
  operationalStatus: OperationalStatusType;
  chargers: StationChargerUnit[];
  lastVerifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PolygonZone {
  _id?: ObjectId;
  zoneCode: string;
  parentZoneCode: string | null;
  zoneType: 'prefecture' | 'highway';
  nameJa: string;
  nameKo: string;
  nameEn: string;
  utilityRegion: UtilityRegion;
  color: string;
  coordinates: [number, number][]; // [lat, lng] polygon or corridor vertices for Leaflet
  statsNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface EvModel {
  _id?: ObjectId;
  vehicleCode: string;
  manufacturerJa: string;
  manufacturerEn: string;
  modelNameJa: string;
  gradeName: string;
  modelYearFrom: number;
  modelYearTo: number | null;
  batteryGrossKwh: number;
  batteryUsableRatio: number;
  batteryNominalVoltageV: number;
  dcConnectorStandard: ConnectorStandard;
  maxDcChargeKw: number;
  maxAcChargeKw: number | null;
  hasOnboard400vBooster: boolean;
  boosterInputVoltageV: number | null;
  boosterMaxKw: number | null;
  boosterMaxCurrentA: number | null;
  chademoAdapterMaxKw: number | null;
  chademoAdapterMaxA: number | null;
  wltcRangeKm: number | null;
  wltcConsumptionWhKm: number | null;
  supportsV2h: boolean | null;
  notesKo: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface VehicleChargerCompatibility {
  _id?: ObjectId;
  vehicleCode: string;
  chargerModelCode: string;
  compatibilityStatus: CompatibilityStatusType;
  symptomCode: string;
  maxEffectiveKwCap: number | null;
  maxEffectiveCurrentCapA: number | null;
  resolutionNoteKo: string;
  officialNoticeUrl: string;
  verifiedAsOf: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ChargingReport {
  _id?: ObjectId;
  stationId: ObjectId;
  stationNameJa?: string;
  unitId?: string;
  portNumber?: number;
  chargerModelCode?: string;
  vehicleCode?: string;
  reporterUserId?: ObjectId | null;
  reporterName: string;
  reportType: ReportTypeEnum;
  observedPeakKw: number | null;
  observedPostBoostKw: number | null;
  observedMaxCurrentA: number | null;
  startSocPct: number | null;
  endSocPct: number | null;
  sessionDurationMin: number | null;
  ambientTempC: number | null;
  simultaneousCarsCount: number | null;
  commentText: string;
  photoUrls: string[];
  moderationStatus: ModerationStatusType;
  moderatedBy?: ObjectId | null;
  moderatedAt?: Date | null;
  reportedAt: Date;
  createdAt: Date;
}

export interface User {
  _id?: ObjectId;
  email: string;
  passwordHash?: string;
  lineUserId?: string;
  firebaseUid?: string;
  pictureUrl?: string;
  authProvider?: 'local' | 'line' | 'firebase';
  nickname: string;
  role: UserRole;
  lang: SupportedLang;
  prefectureCode: string;
  utilityRegion: UtilityRegion;
  status: 'ACTIVE' | 'SUSPENDED';
  lastLoginAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserVehicle {
  _id?: ObjectId;
  userId: ObjectId;
  vehicleCode: string;
  nickname: string;
  currentOdometerKm: number;
  homeElectricityPlanCode: string | null;
  isPrimary: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserChargeCard {
  _id?: ObjectId;
  userId: ObjectId;
  cardProvider: 'ZESP3' | 'eMP' | 'ENEOS' | 'PowerX' | 'Tesla' | 'Other';
  planName: string;
  monthlyFeeJpy: number;
  monthlyFreeMin: number;
  remainingMin: number;
  rolloverMin: number;
  billingCycleDay: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ChargingLog {
  _id?: ObjectId;
  userId: ObjectId;
  userVehicleId: ObjectId | null;
  vehicleCode: string;
  stationId: ObjectId | null;
  stationName: string;
  unitId: string | null;
  chargerModelCode: string | null;
  locationType: 'home' | 'public_fast' | 'public_normal';
  socStart: number;
  socEnd: number;
  chargedKwh: number;
  durationMin: number;
  costJpy: number;
  odometerKm: number | null;
  actualPeakKw: number | null;
  ambientTempC: number | null;
  weatherTags: string[];
  isBusinessTrip: boolean;
  isSuccess: boolean;
  errorCode: string | null;
  memo: string;
  isSharedTelemetry: boolean;
  chargedAt: Date;
  createdAt: Date;
}

export interface ElectricityPlan {
  _id?: ObjectId;
  planCode: string;
  providerNameJa: string;
  providerNameKo: string;
  planNameJa: string;
  planNameKo: string;
  targetRegions: UtilityRegion[];
  planType: 'night_discount' | 'day_night' | 'market_linked' | 'ev_discount' | 'standard_baseline';
  baseFeeMonthlyJpy: number;
  dayRateJpyPerKwh: number;
  nightRateJpyPerKwh: number;
  nightWindowLabel: string;
  renewableAddonJpyPerKwh: number;
  evChargerPerk: string;
  englishSupport: boolean;
  cashbackJpy: number;
  affiliateUrl: string;
  isPrAffiliate: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface BrokerageLead {
  _id?: ObjectId;
  userId: ObjectId | null;
  planCode: string;
  sourceTrigger: 'calculator' | 'my_note' | 'b2b';
  estimatedAnnualSavingJpy: number;
  status: 'clicked' | 'applied' | 'approved';
  createdAt: Date;
}

export interface SubsidyProgram {
  _id?: ObjectId;
  code: string;
  level: 'national' | 'prefecture' | 'municipality';
  prefectureCode: string | null;
  titleJa: string;
  titleKo: string;
  maxEvGrantJpy: number;
  maxV2hGrantJpy: number;
  maxChargerGrantJpy: number;
  budgetStatus: 'OPEN' | 'LOW' | 'CLOSED';
  deadlineText: string;
  conditionsKo: string;
  officialUrl: string;
  updatedAt: Date;
}

export interface CommunityPost {
  _id?: ObjectId;
  userId: ObjectId;
  authorNickname: string;
  authorRole: UserRole;
  boardType: 'notice' | 'qna' | 'vehicle_lounge' | 'station_report';
  vehicleCode: string | null;
  stationId: ObjectId | null;
  stationName: string | null;
  title: string;
  content: string;
  tags: string[];
  likeUserIds: string[];
  likesCount: number;
  commentsCount: number;
  viewsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface CommunityComment {
  _id?: ObjectId;
  postId: ObjectId;
  userId: ObjectId;
  authorNickname: string;
  authorRole: UserRole;
  content: string;
  createdAt: Date;
}

export interface CustomFormFieldSchema {
  _id?: ObjectId;
  target: 'station' | 'charging_log' | 'report';
  fieldKey: string;
  labelJa: string;
  labelKo: string;
  labelEn: string;
  fieldType: 'text' | 'number' | 'boolean' | 'select';
  options: string[];
  required: boolean;
  order: number;
  createdAt: Date;
}
