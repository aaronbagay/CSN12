/**
 * Service wiring (composition root for the non-UI app).
 *
 * Holds: the AppContext bundle passed to every service: Db, Clock, IdGen, DeviceInfo, Notifier,
 * repositories, RecurrenceEngine. Tests build the same bundle with nodeDb + fakeClock + seqIdGen.
 *
 * Spec: TDD §2, §3; ARCHITECTURE §3 (dependency rule: UI -> services -> domain; services -> persistence interfaces)
 */
