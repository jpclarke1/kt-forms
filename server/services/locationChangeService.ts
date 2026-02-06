/**
 * Location Change Detection Service
 * 
 * Detects when a patient has permanently moved to a new location
 * based on their appointment history.
 * 
 * Algorithm:
 * - Requires at least 3 consecutive visits to a new location to consider it a "move"
 * - Ignores one-off visits to different locations
 * - Only updates default location if the patient has been visiting the new location
 *   for at least 3 appointments AND the new location is different from current default
 */

import * as db from "../db";

interface LocationVisit {
  locationId: number | null;
  appointmentDate: Date;
}

interface LocationChangeResult {
  shouldUpdate: boolean;
  newLocationId: number | null;
  reason: string;
  visitHistory: {
    locationId: number | null;
    count: number;
    percentage: number;
  }[];
}

// Minimum consecutive visits to consider a location change
const MIN_CONSECUTIVE_VISITS = 3;

// Minimum total visits to analyze (don't change location for new patients)
const MIN_TOTAL_VISITS = 3;

/**
 * Analyze a patient's appointment history to detect location changes
 */
export async function analyzeLocationChange(patientId: number): Promise<LocationChangeResult> {
  // Get patient's current default location
  const patient = await db.getPatientById(patientId);
  if (!patient) {
    return {
      shouldUpdate: false,
      newLocationId: null,
      reason: "Patient not found",
      visitHistory: [],
    };
  }

  // Get all appointments for this patient, ordered by date (most recent first)
  const appointments = await db.getAppointmentsByPatientId(patientId);
  
  // Filter to only completed appointments with locations
  const completedAppointments = appointments
    .filter(apt => apt.status === 'completed' && apt.locationId)
    .sort((a, b) => new Date(b.appointmentDate).getTime() - new Date(a.appointmentDate).getTime());

  if (completedAppointments.length < MIN_TOTAL_VISITS) {
    return {
      shouldUpdate: false,
      newLocationId: null,
      reason: `Not enough visit history (${completedAppointments.length}/${MIN_TOTAL_VISITS} required)`,
      visitHistory: [],
    };
  }

  // Analyze visit patterns
  const locationCounts: Record<number, number> = {};
  completedAppointments.forEach(apt => {
    if (apt.locationId) {
      locationCounts[apt.locationId] = (locationCounts[apt.locationId] || 0) + 1;
    }
  });

  const totalVisits = completedAppointments.length;
  const visitHistory = Object.entries(locationCounts).map(([locId, count]) => ({
    locationId: parseInt(locId),
    count,
    percentage: Math.round((count / totalVisits) * 100),
  })).sort((a, b) => b.count - a.count);

  // Check for consecutive visits to a new location (most recent appointments)
  const recentAppointments = completedAppointments.slice(0, MIN_CONSECUTIVE_VISITS);
  const recentLocationIds = recentAppointments.map(apt => apt.locationId);
  
  // Check if all recent appointments are at the same location
  const allSameLocation = recentLocationIds.every(id => id === recentLocationIds[0]);
  
  if (!allSameLocation) {
    return {
      shouldUpdate: false,
      newLocationId: null,
      reason: "Recent visits are at different locations - no clear pattern",
      visitHistory,
    };
  }

  const recentLocationId = recentLocationIds[0];
  
  // If recent location is same as current default, no change needed
  if (recentLocationId === patient.defaultLocationId) {
    return {
      shouldUpdate: false,
      newLocationId: null,
      reason: "Recent visits match current default location",
      visitHistory,
    };
  }

  // Check if this is truly a "move" by looking at historical pattern
  // If patient had many visits to old location but now has consecutive visits to new location
  const oldLocationCount = patient.defaultLocationId 
    ? (locationCounts[patient.defaultLocationId] || 0) 
    : 0;
  const newLocationCount = recentLocationId ? (locationCounts[recentLocationId] || 0) : 0;

  // Require at least MIN_CONSECUTIVE_VISITS to the new location
  if (newLocationCount < MIN_CONSECUTIVE_VISITS) {
    return {
      shouldUpdate: false,
      newLocationId: null,
      reason: `New location needs ${MIN_CONSECUTIVE_VISITS} visits (has ${newLocationCount})`,
      visitHistory,
    };
  }

  // If patient has no default location set, set it to their most visited location
  if (!patient.defaultLocationId) {
    return {
      shouldUpdate: true,
      newLocationId: recentLocationId,
      reason: "Setting default location based on visit history (no previous default)",
      visitHistory,
    };
  }

  // Detect location change: consecutive recent visits to new location
  return {
    shouldUpdate: true,
    newLocationId: recentLocationId,
    reason: `Detected location change: ${MIN_CONSECUTIVE_VISITS} consecutive visits to new location`,
    visitHistory,
  };
}

/**
 * Check and update patient's default location if needed
 * Returns true if location was updated
 */
export async function checkAndUpdateDefaultLocation(patientId: number): Promise<{
  updated: boolean;
  result: LocationChangeResult;
}> {
  const result = await analyzeLocationChange(patientId);
  
  if (result.shouldUpdate && result.newLocationId) {
    await db.updatePatient(patientId, { defaultLocationId: result.newLocationId });
    return { updated: true, result };
  }
  
  return { updated: false, result };
}

/**
 * Process location change detection for all patients
 * Typically run as a scheduled job
 */
export async function processAllPatientLocationChanges(): Promise<{
  processed: number;
  updated: number;
  results: { patientId: number; updated: boolean; reason: string }[];
}> {
  const patients = await db.getAllPatients();
  const results: { patientId: number; updated: boolean; reason: string }[] = [];
  let updated = 0;

  for (const patient of patients) {
    const { updated: wasUpdated, result } = await checkAndUpdateDefaultLocation(patient.id);
    results.push({
      patientId: patient.id,
      updated: wasUpdated,
      reason: result.reason,
    });
    if (wasUpdated) updated++;
  }

  return {
    processed: patients.length,
    updated,
    results,
  };
}
