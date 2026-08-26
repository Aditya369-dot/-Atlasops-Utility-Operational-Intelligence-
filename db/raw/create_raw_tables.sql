CREATE TABLE IF NOT EXISTS raw.locations (
    location_id VARCHAR(20) PRIMARY KEY,
    region VARCHAR(30) NOT NULL,
    area_code VARCHAR(50) NOT NULL,
    location_type VARCHAR(30) NOT NULL,
    active BOOLEAN NOT NULL
);

CREATE TABLE IF NOT EXISTS raw.crews (
    crew_id VARCHAR(20) PRIMARY KEY,
    crew_name VARCHAR(100) NOT NULL,
    region VARCHAR(30) NOT NULL,
    experience_level VARCHAR(30) NOT NULL,
    active BOOLEAN NOT NULL
);

CREATE TABLE IF NOT EXISTS raw.materials (
    material_id VARCHAR(20) PRIMARY KEY,
    material_name VARCHAR(150) NOT NULL,
    material_category VARCHAR(30) NOT NULL,
    unit_of_measure VARCHAR(20) NOT NULL,
    active BOOLEAN NOT NULL
);

CREATE TABLE IF NOT EXISTS raw.assets (
    asset_id VARCHAR(20) PRIMARY KEY,
    location_id VARCHAR(20) NOT NULL REFERENCES raw.locations (location_id),
    asset_type VARCHAR(40) NOT NULL,
    manufacturer VARCHAR(100),
    install_date DATE,
    condition VARCHAR(20) NOT NULL,
    criticality VARCHAR(20) NOT NULL,
    failure_count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS raw.work_orders (
    work_order_id VARCHAR(20) PRIMARY KEY,
    asset_id VARCHAR(20) NOT NULL REFERENCES raw.assets (asset_id),
    crew_id VARCHAR(20) REFERENCES raw.crews (crew_id),
    location_id VARCHAR(20) NOT NULL REFERENCES raw.locations (location_id),
    work_type VARCHAR(30) NOT NULL,
    priority VARCHAR(20) NOT NULL,
    status VARCHAR(30) NOT NULL,
    created_at TIMESTAMP NOT NULL,
    scheduled_start TIMESTAMP,
    completed_at TIMESTAMP,
    estimated_hours NUMERIC(12, 2) NOT NULL,
    actual_hours NUMERIC(12, 2) NOT NULL,
    estimated_cost NUMERIC(14, 2) NOT NULL,
    committed_cost NUMERIC(14, 2) NOT NULL,
    actual_cost NUMERIC(14, 2) NOT NULL,
    description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS raw.cost_records (
    cost_record_id VARCHAR(20) PRIMARY KEY,
    work_order_id VARCHAR(20) NOT NULL REFERENCES raw.work_orders (work_order_id),
    cost_type VARCHAR(30) NOT NULL,
    amount NUMERIC(14, 2) NOT NULL,
    recorded_at TIMESTAMP NOT NULL,
    description TEXT
);

CREATE TABLE IF NOT EXISTS raw.work_order_materials (
    work_order_id VARCHAR(20) NOT NULL REFERENCES raw.work_orders (work_order_id),
    material_id VARCHAR(20) NOT NULL REFERENCES raw.materials (material_id),
    quantity_required NUMERIC(14, 2) NOT NULL,
    quantity_available_at_assignment NUMERIC(14, 2) NOT NULL,
    quantity_used NUMERIC(14, 2) NOT NULL,
    unit_cost NUMERIC(14, 2) NOT NULL,
    PRIMARY KEY (work_order_id, material_id)
);

CREATE TABLE IF NOT EXISTS raw.maintenance_events (
    maintenance_event_id VARCHAR(20) PRIMARY KEY,
    asset_id VARCHAR(20) NOT NULL REFERENCES raw.assets (asset_id),
    event_type VARCHAR(30) NOT NULL,
    occurred_at TIMESTAMP NOT NULL,
    duration_hours NUMERIC(12, 2),
    description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS raw.incidents (
    incident_id VARCHAR(20) PRIMARY KEY,
    asset_id VARCHAR(20) NOT NULL REFERENCES raw.assets (asset_id),
    work_order_id VARCHAR(20) REFERENCES raw.work_orders (work_order_id),
    incident_type VARCHAR(40) NOT NULL,
    severity VARCHAR(20) NOT NULL,
    occurred_at TIMESTAMP NOT NULL,
    resolved_at TIMESTAMP,
    description TEXT NOT NULL
);
