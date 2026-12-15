-- ============================================================================
-- zevmap.com Phase 1 MVP Core Database Schema (PostgreSQL 16 + PostGIS 3.4)
-- Migration: 001_init_zevmap_mvp.sql
-- Target Region: Japan EV Charging Infrastructure (CHAdeMO / NACS / AC)
-- ============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TYPE charging_category AS ENUM ('DC_FAST', 'AC_NORMAL');
CREATE TYPE connector_standard AS ENUM ('CHADEMO', 'NACS', 'J1772_TYPE1', 'CCS1', 'CCS2', 'AC_OUTLET_200V');
CREATE TYPE charger_architecture AS ENUM ('INTEGRATED', 'SEPARATED_DISPENSER', 'BATTERY_BUFFERED');
CREATE TYPE power_sharing_mode AS ENUM ('NONE', 'DYNAMIC_SHARED', 'FIXED_SPLIT', 'SPLIT_CABINET_DYNAMIC', 'FIRST_COME_DYNAMIC');
CREATE TYPE cable_cooling_type AS ENUM ('AIR_COOLED', 'AIR_COOLED_TEMP_MGMT', 'LIQUID_COOLED', 'UNKNOWN');
CREATE TYPE spec_confidence_level AS ENUM ('OFFICIAL_CATALOG', 'OPERATOR_DISCLOSURE', 'OPERATOR_AND_FIELD', 'ESTIMATED');
CREATE TYPE billing_model_type AS ENUM ('PER_MINUTE', 'PER_KWH', 'HYBRID', 'FLAT_PASS', 'FREE');
CREATE TYPE road_category_type AS ENUM ('HIGHWAY_SAPA', 'GENERAL_ROAD', 'COMMERCIAL_FACILITY', 'DEALER', 'ACCOMMODATION', 'PUBLIC_FACILITY', 'PARKING_LOT');
CREATE TYPE highway_direction_type AS ENUM ('NONE', 'UPBOUND', 'DOWNBOUND', 'INBOUND', 'OUTBOUND', 'BOTH');
CREATE TYPE parking_fee_type AS ENUM ('FREE', 'CONDITIONAL_FREE', 'PAID', 'HIGHWAY_TOLL_ONLY', 'UNKNOWN');
CREATE TYPE operational_status_type AS ENUM ('OPERATIONAL', 'PARTIAL_OUTAGE', 'OUT_OF_SERVICE', 'UNDER_CONSTRUCTION', 'DECOMMISSIONED');
CREATE TYPE port_realtime_status AS ENUM ('AVAILABLE', 'CHARGING', 'RESERVED', 'FAULTED', 'OFFLINE', 'UNKNOWN');
CREATE TYPE compatibility_status_type AS ENUM ('COMPATIBLE', 'LIMITED_OUTPUT', 'KNOWN_ERROR', 'INCOMPATIBLE', 'RESOLVED_BY_SW_UPDATE', 'RESOLVED');
CREATE TYPE report_type_enum AS ENUM ('CHARGE_SUCCESS', 'CHARGE_FAILURE', 'MODEL_IDENTIFICATION', 'OUTAGE_REPORT', 'TARIFF_UPDATE');
CREATE TYPE moderation_status_type AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

CREATE OR REPLACE FUNCTION fn_set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TABLE charger_models (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  model_code VARCHAR(64) NOT NULL UNIQUE,
  manufacturer_ja VARCHAR(64) NOT NULL,
  manufacturer_en VARCHAR(64) NOT NULL,
  series_name VARCHAR(80) NOT NULL,
  display_name_ja VARCHAR(120) NOT NULL,
  display_name_ko VARCHAR(120) NOT NULL,
  official_model_numbers TEXT[] NOT NULL DEFAULT '{}',
  charging_category charging_category NOT NULL DEFAULT 'DC_FAST',
  connector_standards connector_standard[] NOT NULL,
  chademo_protocol_rev VARCHAR(16),
  ocpp_versions TEXT[] NOT NULL DEFAULT '{}',
  port_count SMALLINT NOT NULL CHECK (port_count >= 1 AND port_count <= 16),
  architecture_type charger_architecture NOT NULL DEFAULT 'INTEGRATED',
  total_system_power_kw NUMERIC(6,2) NOT NULL CHECK (total_system_power_kw > 0),
  max_single_port_kw NUMERIC(6,2) NOT NULL CHECK (max_single_port_kw > 0),
  continuous_single_port_kw NUMERIC(6,2) CHECK (continuous_single_port_kw > 0),
  simultaneous_per_port_kw NUMERIC(6,2) CHECK (simultaneous_per_port_kw > 0),
  output_voltage_min_v SMALLINT CHECK (output_voltage_min_v > 0),
  output_voltage_max_v SMALLINT CHECK (output_voltage_max_v > 0),
  max_boost_current_a NUMERIC(5,1) CHECK (max_boost_current_a > 0),
  continuous_current_a NUMERIC(5,1) CHECK (continuous_current_a > 0),
  has_boost_mode BOOLEAN NOT NULL DEFAULT FALSE,
  boost_duration_min SMALLINT CHECK (boost_duration_min > 0),
  boost_profile_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  power_sharing_mode power_sharing_mode NOT NULL DEFAULT 'NONE',
  power_sharing_spec_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  has_built_in_battery BOOLEAN NOT NULL DEFAULT FALSE,
  battery_capacity_kwh NUMERIC(6,1) CHECK (battery_capacity_kwh > 0),
  cable_cooling_type cable_cooling_type NOT NULL DEFAULT 'UNKNOWN',
  cable_length_m NUMERIC(4,1) CHECK (cable_length_m > 0),
  max_session_minutes SMALLINT DEFAULT 30 CHECK (max_session_minutes > 0),
  input_power_spec VARCHAR(80),
  conversion_efficiency_pct NUMERIC(4,1) CHECK (conversion_efficiency_pct > 0 AND conversion_efficiency_pct <= 100),
  ip_rating VARCHAR(16),
  min_operating_temp_c SMALLINT,
  max_operating_temp_c SMALLINT,
  release_year SMALLINT CHECK (release_year BETWEEN 2009 AND 2035),
  is_discontinued BOOLEAN NOT NULL DEFAULT FALSE,
  spec_confidence spec_confidence_level NOT NULL DEFAULT 'OFFICIAL_CATALOG',
  notes_ko TEXT,
  source_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE charging_networks (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  network_code VARCHAR(48) NOT NULL UNIQUE,
  name_ja VARCHAR(100) NOT NULL,
  name_ko VARCHAR(100) NOT NULL,
  operator_company_ja VARCHAR(120),
  auth_methods TEXT[] NOT NULL DEFAULT '{}',
  billing_model billing_model_type NOT NULL,
  supports_emp_roaming BOOLEAN NOT NULL DEFAULT FALSE,
  tariff_summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  official_url TEXT,
  tariff_effective_from DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE charging_stations (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  external_source VARCHAR(32),
  external_source_id VARCHAR(100),
  name_ja VARCHAR(200) NOT NULL,
  name_kana VARCHAR(200),
  name_ko VARCHAR(200),
  prefecture_code CHAR(2) NOT NULL CHECK (prefecture_code ~ '^(0[1-9]|[1-3][0-9]|4[0-7])$'),
  municipality_ja VARCHAR(80) NOT NULL,
  address_ja VARCHAR(255) NOT NULL,
  postal_code CHAR(8),
  location GEOGRAPHY(POINT, 4326) NOT NULL,
  road_category road_category_type NOT NULL DEFAULT 'GENERAL_ROAD',
  highway_name_ja VARCHAR(80),
  highway_direction highway_direction_type NOT NULL DEFAULT 'NONE',
  primary_network_id BIGINT REFERENCES charging_networks(id) ON DELETE SET NULL,
  is_24h BOOLEAN NOT NULL DEFAULT TRUE,
  operating_hours_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  parking_fee_type parking_fee_type NOT NULL DEFAULT 'UNKNOWN',
  parking_notes_ja TEXT,
  has_roof BOOLEAN NOT NULL DEFAULT FALSE,
  reservation_supported BOOLEAN NOT NULL DEFAULT FALSE,
  phone_number VARCHAR(32),
  custom_fields_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  max_output_kw_cached NUMERIC(6,2) NOT NULL DEFAULT 0,
  fast_port_count_cached SMALLINT NOT NULL DEFAULT 0,
  normal_port_count_cached SMALLINT NOT NULL DEFAULT 0,
  supports_1000v_cached BOOLEAN NOT NULL DEFAULT FALSE,
  supports_nacs_cached BOOLEAN NOT NULL DEFAULT FALSE,
  has_compat_warning_cached BOOLEAN NOT NULL DEFAULT FALSE,
  operational_status operational_status_type NOT NULL DEFAULT 'OPERATIONAL',
  last_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_stations_external UNIQUE (external_source, external_source_id)
);

CREATE TABLE station_chargers (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  station_id BIGINT NOT NULL REFERENCES charging_stations(id) ON DELETE CASCADE,
  charger_model_id BIGINT NOT NULL REFERENCES charger_models(id) ON DELETE RESTRICT,
  network_id BIGINT REFERENCES charging_networks(id) ON DELETE SET NULL,
  unit_label VARCHAR(64) NOT NULL,
  installed_date DATE,
  firmware_or_upgrade_tag VARCHAR(64),
  override_max_kw NUMERIC(6,2) CHECK (override_max_kw > 0),
  override_voltage_max_v SMALLINT CHECK (override_voltage_max_v > 0),
  billing_mode billing_model_type NOT NULL DEFAULT 'PER_MINUTE',
  operational_status operational_status_type NOT NULL DEFAULT 'OPERATIONAL',
  model_verified BOOLEAN NOT NULL DEFAULT FALSE,
  notes_ko TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_station_charger_label UNIQUE (station_id, unit_label)
);

CREATE TABLE charger_ports (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  station_charger_id BIGINT NOT NULL REFERENCES station_chargers(id) ON DELETE CASCADE,
  port_number SMALLINT NOT NULL CHECK (port_number >= 1),
  port_label VARCHAR(64),
  power_cabinet_group VARCHAR(16) NOT NULL DEFAULT 'SHARED',
  connector_type connector_standard NOT NULL,
  port_max_kw NUMERIC(6,2) NOT NULL CHECK (port_max_kw > 0),
  port_continuous_kw NUMERIC(6,2) CHECK (port_continuous_kw > 0),
  port_voltage_min_v SMALLINT CHECK (port_voltage_min_v > 0),
  port_voltage_max_v SMALLINT CHECK (port_voltage_max_v > 0),
  port_max_current_a NUMERIC(5,1) CHECK (port_max_current_a > 0),
  port_continuous_current_a NUMERIC(5,1) CHECK (port_continuous_current_a > 0),
  port_boost_duration_min SMALLINT CHECK (port_boost_duration_min > 0),
  realtime_status port_realtime_status NOT NULL DEFAULT 'UNKNOWN',
  status_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_charger_port_num UNIQUE (station_charger_id, port_number)
);

CREATE TABLE ev_models (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vehicle_code VARCHAR(64) NOT NULL UNIQUE,
  manufacturer_ja VARCHAR(64) NOT NULL,
  manufacturer_en VARCHAR(64) NOT NULL,
  model_name_ja VARCHAR(80) NOT NULL,
  grade_name VARCHAR(80) NOT NULL,
  model_year_from SMALLINT NOT NULL,
  model_year_to SMALLINT,
  battery_gross_kwh NUMERIC(5,2) NOT NULL CHECK (battery_gross_kwh > 0),
  battery_usable_ratio NUMERIC(4,3) NOT NULL DEFAULT 0.930,
  battery_nominal_voltage_v NUMERIC(5,1) NOT NULL CHECK (battery_nominal_voltage_v > 0),
  dc_connector_standard connector_standard NOT NULL DEFAULT 'CHADEMO',
  max_dc_charge_kw NUMERIC(5,1) NOT NULL CHECK (max_dc_charge_kw > 0),
  max_ac_charge_kw NUMERIC(4,1) CHECK (max_ac_charge_kw > 0),
  has_onboard_400v_booster BOOLEAN NOT NULL DEFAULT FALSE,
  booster_input_voltage_v NUMERIC(5,1),
  booster_max_kw NUMERIC(5,1),
  booster_max_current_a NUMERIC(5,1),
  chademo_adapter_max_kw NUMERIC(5,1),
  chademo_adapter_max_a NUMERIC(5,1),
  wltc_range_km SMALLINT CHECK (wltc_range_km > 0),
  wltc_consumption_wh_km NUMERIC(5,1) CHECK (wltc_consumption_wh_km > 0),
  supports_v2h BOOLEAN,
  notes_ko TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE vehicle_charger_compatibilities (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ev_model_id BIGINT NOT NULL REFERENCES ev_models(id) ON DELETE CASCADE,
  charger_model_id BIGINT NOT NULL REFERENCES charger_models(id) ON DELETE CASCADE,
  compatibility_status compatibility_status_type NOT NULL,
  symptom_code VARCHAR(48),
  max_effective_kw_cap NUMERIC(5,1),
  max_effective_current_cap_a NUMERIC(5,1),
  resolution_note_ko TEXT NOT NULL,
  official_notice_url TEXT,
  verified_as_of DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_ev_charger_compat UNIQUE (ev_model_id, charger_model_id)
);

CREATE TABLE charging_reports (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  station_id BIGINT NOT NULL REFERENCES charging_stations(id) ON DELETE CASCADE,
  station_charger_id BIGINT REFERENCES station_chargers(id) ON DELETE SET NULL,
  charger_port_id BIGINT REFERENCES charger_ports(id) ON DELETE SET NULL,
  ev_model_id BIGINT REFERENCES ev_models(id) ON DELETE SET NULL,
  reporter_user_id UUID,
  report_type report_type_enum NOT NULL,
  observed_peak_kw NUMERIC(5,1),
  observed_post_boost_kw NUMERIC(5,1),
  observed_max_current_a NUMERIC(5,1),
  start_soc_pct SMALLINT,
  end_soc_pct SMALLINT,
  session_duration_min SMALLINT,
  ambient_temp_c SMALLINT,
  simultaneous_cars_count SMALLINT,
  comment_text TEXT,
  photo_urls TEXT[] NOT NULL DEFAULT '{}',
  moderation_status moderation_status_type NOT NULL DEFAULT 'PENDING',
  reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_stations_location_gist ON charging_stations USING GIST (location);
CREATE INDEX idx_stations_name_trgm ON charging_stations USING GIN (name_ja gin_trgm_ops);
CREATE INDEX idx_charger_models_mfr ON charger_models (manufacturer_en, max_single_port_kw DESC);
CREATE INDEX idx_compat_ev ON vehicle_charger_compatibilities (ev_model_id, compatibility_status);

COMMIT;
