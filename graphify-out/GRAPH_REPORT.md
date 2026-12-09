# Graph Report - .  (2026-10-21)

## Corpus Check
- 228 files · ~143,041 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 1332 nodes · 2301 edges · 103 communities detected
- Extraction: 100% EXTRACTED · 0% INFERRED · 0% AMBIGUOUS
- Token cost: 0 input · 0 output

## God Nodes (most connected - your core abstractions)
1. `WorkersWriteEndpointTests` - 43 edges
2. `PayrollSettingsUpdateTests` - 35 edges
3. `WorkerOvertimeRateTests` - 34 edges
4. `UserManagementTests` - 24 edges
5. `LoginEndpointTests` - 21 edges
6. `AdminSeederTests` - 19 edges
7. `WorkersReadEndpointTests` - 19 edges
8. `WorkerConstraintTests` - 18 edges
9. `WorkerService` - 17 edges
10. `PayrollSnapshotIntegrityTests` - 17 edges

## Surprising Connections (you probably didn't know these)
- `PayrollController` --inherits--> `ControllerBase`  [EXTRACTED]
  apps\api\Controllers\PayrollController.cs →   _Bridges community 3 → community 38_
- `WorkersController` --inherits--> `ControllerBase`  [EXTRACTED]
  apps\api\Controllers\WorkersController.cs →   _Bridges community 3 → community 31_
- `AdminSeederTests` --inherits--> `IAsyncLifetime`  [EXTRACTED]
  apps\api.tests\Integration\AdminSeederTests.cs →   _Bridges community 4 → community 13_
- `WorkersReadEndpointTests` --inherits--> `IAsyncLifetime`  [EXTRACTED]
  apps\api.tests\Integration\WorkersReadEndpointTests.cs →   _Bridges community 4 → community 20_
- `AttendanceApprovalTests` --inherits--> `IClassFixture`  [EXTRACTED]
  apps\api.tests\Integration\AttendanceApprovalTests.cs →   _Bridges community 23 → community 1_

## Communities

### Community 0 - "Community 0"
Cohesion: 0.02
Nodes (35): AdminSeeder, apiDelete(), apiDeleteJson(), ApiError, apiGet(), apiGetBlob(), apiPost(), apiPut() (+27 more)

### Community 1 - "Community 1"
Cohesion: 0.03
Nodes (14): AttendanceConstraintTests, AttendanceEndpointTests, AuthorizationMatrixTests, AuthServiceTests, Scope, CurrentUserEndpointTests, HealthEndpointTests, IAsyncDisposable (+6 more)

### Community 2 - "Community 2"
Cohesion: 0.04
Nodes (15): ApprovalStatuses, Attendance, changed(), formFromRow(), previewPay(), validateHours(), approveAll(), approveOne() (+7 more)

### Community 3 - "Community 3"
Cohesion: 0.05
Nodes (10): AttendanceController, AuthController, ControllerBase, DeductionsController, DeductionTypesController, HealthController, LeaveController, ProbeController (+2 more)

### Community 4 - "Community 4"
Cohesion: 0.06
Nodes (12): ApiFixture, DbCommandInterceptor, IAsyncLifetime, IHttpContextAccessor, PauseBeforeAttendance, PayrollCoherenceTests, PayrollServiceTests, FailAfterAuditSql (+4 more)

### Community 5 - "Community 5"
Cohesion: 0.04
Nodes (21): HrPayroll.Api.Data.Migrations, Initial, AddUsersAndAuditLogs, HrPayroll.Api.Data.Migrations, AddWorkersAndPayrollSettings, HrPayroll.Api.Data.Migrations, AddOvertimeRates, HrPayroll.Api.Data.Migrations (+13 more)

### Community 6 - "Community 6"
Cohesion: 0.15
Nodes (1): WorkersWriteEndpointTests

### Community 7 - "Community 7"
Cohesion: 0.08
Nodes (15): submit(), validatePassword(), handleSubmit(), showServerFailure(), code(), fillValid(), name(), rate() (+7 more)

### Community 8 - "Community 8"
Cohesion: 0.21
Nodes (1): PayrollSettingsUpdateTests

### Community 9 - "Community 9"
Cohesion: 0.07
Nodes (13): AttendanceConfiguration, AuditLogConfiguration, DeductionTypeConfiguration, PayrollDeductionLineConfiguration, PayrollDetailDeductionsConfiguration, WorkerDeductionConfiguration, IEntityTypeConfiguration, LeaveRequestConfiguration (+5 more)

### Community 10 - "Community 10"
Cohesion: 0.21
Nodes (1): WorkerOvertimeRateTests

### Community 11 - "Community 11"
Cohesion: 0.18
Nodes (1): UserManagementTests

### Community 12 - "Community 12"
Cohesion: 0.12
Nodes (7): downloadPdf(), saveBlob(), changeFinalisation(), downloadPayslips(), exportPdf(), failure(), print()

### Community 13 - "Community 13"
Cohesion: 0.25
Nodes (3): AdminSeederTests, TestEnvironment, IHostEnvironment

### Community 14 - "Community 14"
Cohesion: 0.12
Nodes (9): DeductionType, PayrollDeductionLine, WorkerDeduction, addType(), draftFrom(), errorMessage(), firstProblem(), save() (+1 more)

### Community 15 - "Community 15"
Cohesion: 0.2
Nodes (5): DbTransactionInterceptor, IAuditLogger, LeaveIntegrityTests, PauseAfterLookup, ThrowingAudit

### Community 16 - "Community 16"
Cohesion: 0.19
Nodes (1): LoginEndpointTests

### Community 17 - "Community 17"
Cohesion: 0.15
Nodes (9): decimalPlaces(), hasChanged(), normalizeValues(), toSettingsBody(), trimValues(), validateBasicHours(), validateOvertimeRate(), validateRequiredText() (+1 more)

### Community 18 - "Community 18"
Cohesion: 0.29
Nodes (1): WorkerService

### Community 19 - "Community 19"
Cohesion: 0.22
Nodes (1): WorkerConstraintTests

### Community 20 - "Community 20"
Cohesion: 0.2
Nodes (1): WorkersReadEndpointTests

### Community 21 - "Community 21"
Cohesion: 0.26
Nodes (2): PdfCanvas, PdfLetterhead

### Community 22 - "Community 22"
Cohesion: 0.34
Nodes (1): UserService

### Community 23 - "Community 23"
Cohesion: 0.38
Nodes (1): AttendanceApprovalTests

### Community 24 - "Community 24"
Cohesion: 0.35
Nodes (1): LeaveTests

### Community 25 - "Community 25"
Cohesion: 0.34
Nodes (1): AttendanceService

### Community 26 - "Community 26"
Cohesion: 0.23
Nodes (3): PayrollPdf, PdfStyle, PdfText

### Community 27 - "Community 27"
Cohesion: 0.38
Nodes (1): DeductionsAndPayslipTests

### Community 28 - "Community 28"
Cohesion: 0.18
Nodes (6): AttendanceLockAndDateTests, FixedTime, LockedMonth, IPayrollPeriodLock, BoundaryTime, TimeProvider

### Community 29 - "Community 29"
Cohesion: 0.26
Nodes (1): WageRedactionTests

### Community 30 - "Community 30"
Cohesion: 0.33
Nodes (1): PayrollService

### Community 31 - "Community 31"
Cohesion: 0.26
Nodes (1): WorkersController

### Community 32 - "Community 32"
Cohesion: 0.36
Nodes (1): DeductionService

### Community 33 - "Community 33"
Cohesion: 0.36
Nodes (1): AttendanceRulesTests

### Community 34 - "Community 34"
Cohesion: 0.24
Nodes (1): WorkersAuthorizationTests

### Community 35 - "Community 35"
Cohesion: 0.38
Nodes (1): LeaveService

### Community 36 - "Community 36"
Cohesion: 0.25
Nodes (1): TestWorkers

### Community 37 - "Community 37"
Cohesion: 0.4
Nodes (1): AuditLoggerTests

### Community 38 - "Community 38"
Cohesion: 0.36
Nodes (1): PayrollController

### Community 39 - "Community 39"
Cohesion: 0.47
Nodes (1): AttendanceFinalisedSnapshotPayTests

### Community 40 - "Community 40"
Cohesion: 0.24
Nodes (1): PayrollSettingsTests

### Community 41 - "Community 41"
Cohesion: 0.39
Nodes (1): SettingsService

### Community 42 - "Community 42"
Cohesion: 0.47
Nodes (1): LoginRateLimitTests

### Community 43 - "Community 43"
Cohesion: 0.43
Nodes (1): ExceptionHandlingMiddlewareTests

### Community 44 - "Community 44"
Cohesion: 0.43
Nodes (1): AuthService

### Community 45 - "Community 45"
Cohesion: 0.38
Nodes (2): IPayrollPeriodLock, PayrollPeriodLock

### Community 46 - "Community 46"
Cohesion: 0.43
Nodes (1): TestUsers

### Community 47 - "Community 47"
Cohesion: 0.48
Nodes (1): CorrelationIdMiddlewareTests

### Community 48 - "Community 48"
Cohesion: 0.57
Nodes (1): PayrollCalculatorTests

### Community 49 - "Community 49"
Cohesion: 0.33
Nodes (2): CapturingLogger, ILogger

### Community 50 - "Community 50"
Cohesion: 0.4
Nodes (3): AppDbContextModelSnapshot, HrPayroll.Api.Data.Migrations, ModelSnapshot

### Community 51 - "Community 51"
Cohesion: 0.5
Nodes (2): AuditLogger, IAuditLogger

### Community 52 - "Community 52"
Cohesion: 0.4
Nodes (1): PayrollCalculator

### Community 53 - "Community 53"
Cohesion: 0.5
Nodes (2): IAuthorizationMiddlewareResultHandler, UnmatchedRouteFriendlyAuthorizationResultHandler

### Community 54 - "Community 54"
Cohesion: 0.5
Nodes (2): AppDbContext, DbContext

### Community 55 - "Community 55"
Cohesion: 0.5
Nodes (2): DesignTimeDbContextFactory, IDesignTimeDbContextFactory

### Community 56 - "Community 56"
Cohesion: 0.5
Nodes (2): HrPayroll.Api.Data.Migrations, Initial

### Community 57 - "Community 57"
Cohesion: 0.5
Nodes (2): AddUsersAndAuditLogs, HrPayroll.Api.Data.Migrations

### Community 58 - "Community 58"
Cohesion: 0.5
Nodes (2): AddWorkersAndPayrollSettings, HrPayroll.Api.Data.Migrations

### Community 59 - "Community 59"
Cohesion: 0.5
Nodes (2): AddOvertimeRates, HrPayroll.Api.Data.Migrations

### Community 60 - "Community 60"
Cohesion: 0.5
Nodes (2): AddAttendance, HrPayroll.Api.Data.Migrations

### Community 61 - "Community 61"
Cohesion: 0.5
Nodes (2): AddPayrollSnapshots, HrPayroll.Api.Data.Migrations

### Community 62 - "Community 62"
Cohesion: 0.5
Nodes (2): AddLeaveRequests, HrPayroll.Api.Data.Migrations

### Community 63 - "Community 63"
Cohesion: 0.5
Nodes (2): HrPayroll.Api.Data.Migrations, ManagerSupervisorRoles

### Community 64 - "Community 64"
Cohesion: 0.5
Nodes (2): AttendanceApproval, HrPayroll.Api.Data.Migrations

### Community 65 - "Community 65"
Cohesion: 0.5
Nodes (2): HrPayroll.Api.Data.Migrations, PayslipsAndDeductions

### Community 66 - "Community 66"
Cohesion: 0.5
Nodes (3): ApproveAttendanceRequest, AttendanceRequest, RejectAttendanceRequest

### Community 67 - "Community 67"
Cohesion: 0.5
Nodes (3): DeductionTypeRequest, MonthDeductionsSaveRequest, MonthDeductionWorkerRequest

### Community 68 - "Community 68"
Cohesion: 0.67
Nodes (1): CorrelationIdMiddleware

### Community 69 - "Community 69"
Cohesion: 0.5
Nodes (2): IExceptionFilter, PayrollConflictFilter

### Community 70 - "Community 70"
Cohesion: 0.67
Nodes (1): PayslipPdf

### Community 71 - "Community 71"
Cohesion: 0.5
Nodes (2): ApiFactory, WebApplicationFactory

### Community 72 - "Community 72"
Cohesion: 0.5
Nodes (1): PayrollPdfTests

### Community 73 - "Community 73"
Cohesion: 0.5
Nodes (1): PayrollSummaryTests

### Community 74 - "Community 74"
Cohesion: 0.67
Nodes (2): PayrollDetail, PayrollPeriod

### Community 75 - "Community 75"
Cohesion: 0.67
Nodes (1): ExceptionHandlingMiddleware

### Community 76 - "Community 76"
Cohesion: 0.67
Nodes (1): PayslipService

### Community 77 - "Community 77"
Cohesion: 1.0
Nodes (1): JwtOptions

### Community 78 - "Community 78"
Cohesion: 1.0
Nodes (1): Policies

### Community 79 - "Community 79"
Cohesion: 1.0
Nodes (1): RateLimitPolicies

### Community 80 - "Community 80"
Cohesion: 1.0
Nodes (1): Roles

### Community 81 - "Community 81"
Cohesion: 1.0
Nodes (1): AuditLog

### Community 82 - "Community 82"
Cohesion: 1.0
Nodes (1): LeaveRequest

### Community 83 - "Community 83"
Cohesion: 1.0
Nodes (1): PayrollSettings

### Community 84 - "Community 84"
Cohesion: 1.0
Nodes (1): User

### Community 85 - "Community 85"
Cohesion: 1.0
Nodes (1): Worker

### Community 86 - "Community 86"
Cohesion: 1.0
Nodes (0): 

### Community 87 - "Community 87"
Cohesion: 1.0
Nodes (0): 

### Community 88 - "Community 88"
Cohesion: 1.0
Nodes (0): 

### Community 89 - "Community 89"
Cohesion: 1.0
Nodes (0): 

### Community 90 - "Community 90"
Cohesion: 1.0
Nodes (0): 

### Community 91 - "Community 91"
Cohesion: 1.0
Nodes (0): 

### Community 92 - "Community 92"
Cohesion: 1.0
Nodes (0): 

### Community 93 - "Community 93"
Cohesion: 1.0
Nodes (0): 

### Community 94 - "Community 94"
Cohesion: 1.0
Nodes (0): 

### Community 95 - "Community 95"
Cohesion: 1.0
Nodes (0): 

### Community 96 - "Community 96"
Cohesion: 1.0
Nodes (0): 

### Community 97 - "Community 97"
Cohesion: 1.0
Nodes (0): 

### Community 98 - "Community 98"
Cohesion: 1.0
Nodes (0): 

### Community 99 - "Community 99"
Cohesion: 1.0
Nodes (0): 

### Community 100 - "Community 100"
Cohesion: 1.0
Nodes (0): 

### Community 101 - "Community 101"
Cohesion: 1.0
Nodes (0): 

### Community 102 - "Community 102"
Cohesion: 1.0
Nodes (0): 

## Knowledge Gaps
- **43 isolated node(s):** `JwtOptions`, `Policies`, `RateLimitPolicies`, `Roles`, `Attendance` (+38 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **Thin community `Community 77`** (2 nodes): `JwtOptions.cs`, `JwtOptions`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 78`** (2 nodes): `Policies.cs`, `Policies`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 79`** (2 nodes): `RateLimitPolicies.cs`, `RateLimitPolicies`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 80`** (2 nodes): `Roles.cs`, `Roles`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 81`** (2 nodes): `AuditLog.cs`, `AuditLog`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 82`** (2 nodes): `LeaveRequest.cs`, `LeaveRequest`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 83`** (2 nodes): `PayrollSettings.cs`, `PayrollSettings`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 84`** (2 nodes): `User.cs`, `User`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 85`** (2 nodes): `Worker.cs`, `Worker`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 86`** (2 nodes): `serviceWorker.test.ts`, `loadWorker()`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 87`** (1 nodes): `AuthDtos.cs`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 88`** (1 nodes): `HealthResponse.cs`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 89`** (1 nodes): `LeaveDtos.cs`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 90`** (1 nodes): `PayrollDtos.cs`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 91`** (1 nodes): `PayrollMutationRequests.cs`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 92`** (1 nodes): `PayrollSettingsDtos.cs`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 93`** (1 nodes): `UserDtos.cs`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 94`** (1 nodes): `WorkerDtos.cs`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 95`** (1 nodes): `HrPayroll.Api.AssemblyInfo.cs`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 96`** (1 nodes): `HrPayroll.Api.GlobalUsings.g.cs`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 97`** (1 nodes): `FieldChange.cs`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 98`** (1 nodes): `HrPayroll.Api.Tests.AssemblyInfo.cs`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 99`** (1 nodes): `HrPayroll.Api.Tests.GlobalUsings.g.cs`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 100`** (1 nodes): `vite.config.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 101`** (1 nodes): `sw.js`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.
- **Thin community `Community 102`** (1 nodes): `test-setup.ts`
  Too small to be a meaningful cluster - may be noise or needs more connections extracted.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `WorkersReadEndpointTests` connect `Community 20` to `Community 1`, `Community 4`?**
  _High betweenness centrality (0.065) - this node is a cross-community bridge._
- **Why does `WorkersWriteEndpointTests` connect `Community 6` to `Community 0`, `Community 1`?**
  _High betweenness centrality (0.047) - this node is a cross-community bridge._
- **Why does `PayrollSettingsUpdateTests` connect `Community 8` to `Community 0`, `Community 1`?**
  _High betweenness centrality (0.039) - this node is a cross-community bridge._
- **What connects `JwtOptions`, `Policies`, `RateLimitPolicies` to the rest of the system?**
  _43 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Community 0` be split into smaller, more focused modules?**
  _Cohesion score 0.02 - nodes in this community are weakly interconnected._
- **Should `Community 1` be split into smaller, more focused modules?**
  _Cohesion score 0.03 - nodes in this community are weakly interconnected._
- **Should `Community 2` be split into smaller, more focused modules?**
  _Cohesion score 0.04 - nodes in this community are weakly interconnected._