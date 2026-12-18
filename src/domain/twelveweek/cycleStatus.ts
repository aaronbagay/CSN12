/**
 * Cycle state machine: draft -> active -> review -> closed.
 *
 * Holds: nextStatus(cycle, today) (draft->active at start_date, active->review at week 13 start;
 * closed only via closeCycle), idempotent so it can run after the app was closed for days,
 * and canWrite(cycle) (closed => read-only, CYCLE_CLOSED).
 *
 * Spec: TDD §4.6; SRS FR-CY-03, FR-RV-01, FR-RV-06
 * Tests: TC-CY-04, TC-RV-01, TC-RV-11 (driven by MaintenanceService)
 */


import { AppError } from '../errors';
import {addDays} from '../time/localDateTime';

type CycleStatus = 'draft' | 'active' | 'review' | 'closed';


export function assertWritable(cycle: {status: CycleStatus}){
    if (cycle.status === 'closed') {
        throw new AppError('CYCLE_CLOSED');
    }
}


export function nextStatus(cycle: { startDate: string; status: CycleStatus; }, today: string): CycleStatus {
    const week13Start = addDays(cycle.startDate, 84); // first day of Week 13

    if (cycle.status === 'closed') return 'closed';   // only closeCycle sets this, and it never changes
    if (today >= week13Start) return 'review';        // draft OR active jumps straight here
    if (today >= cycle.startDate) {
        return cycle.status === 'review' ? 'review' : 'active';   // never go backwards
    }
      
    return cycle.status;}                             // before the start date: no changea   