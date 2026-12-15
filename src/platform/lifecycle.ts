/**
 * App lifecycle signals -> services.
 *
 * Holds: app start sequence (open DB -> migrate -> quick_check -> MaintenanceService.run -> replan -> render),
 * resume, BOOT/TIME_CHANGED signals from native, desktop local-midnight timer that runs MaintenanceService
 * while the window is hidden, system Clock implementation.
 *
 * Spec: TDD §5.3, §6.1 (triggers), §6.3 (midnight timer)
 * Tests: TC-WP-17
 */
