# Code.gs Static Function Index — 2026-12-14

Source: `Code.gs` on main commit `1b132f02eecedecb22ee8db8babc94096bd121a2`
Scope: static repository source inventory only. This is not proof of deployed Apps Script equality.

## Metrics

- File length: 243,054 characters.
- Lines: 4,601.
- Top-level function declarations: 182.
- Top-level const arrow-function declarations detected by static pattern: 24.
- Duplicate top-level function declaration names: none detected.
- doPost case labels: 53.

## Important interpretation

This index is a navigation aid, not a full semantic audit. It does not prove caller/callee relationships, all indirect side effects, read/write ranges, installed triggers, or production deployment state. Every function must still be inspected with its call graph and Apps Script service effects. The three Code.gs candidates in the repository are not identical.

## doPost action labels

- `validateTransaction`
- `validateImportedItems`
- `getRequestStatus`
- `syncTransaction`
- `syncBatch`
- `bulkSync`
- `getTransactionStatus`
- `bootstrap`
- `addTransaction`
- `addTransactionBatch`
- `bulkTransaction`
- `reconcileBatch`
- `getStock`
- `getStockByCode`
- `getAllStock`
- `getStockAll`
- `getLowStock`
- `getStockoutRisk`
- `getLastUpdate`
- `getTransactionHistory`
- `searchByName`
- `getDashboard`
- `getDashboardData`
- `getDashboardLegacy`
- `refreshDashboard`
- `syncDivision`
- `syncDivisionStock`
- `writePO`
- `writePORecommendations`
- `generatePO`
- `writePurchaseOrder`
- `submitPO`
- `sendPO`
- `runPOAnalysis`
- `getPOAnalysis`
- `logDailySnapshot`
- `clearMasterCache`
- `maintenanceCleanup`
- `getConfig`
- `getAgentKnowledge`
- `diagnoseStockFormulas`
- `setupConfig`
- `setActivePeriod`
- `setupNewPeriod`
- `status`
- `ping`
- `healthCheck`
- `getStockDelta`
- `getStatusPO`
- `recordPOArrival`
- `getPORequestStatus`
- `refreshDashboardPO`
- `getSyncMetrics`

## Top-level function declarations in source order

- L159 `getSpreadsheetId`
- L173 `getSS`
- L180 `getConfigSheet_`
- L185 `readConfig_`
- L200 `getConfigReadOnly_`
- L217 `getAgentKnowledge`
- L237 `setupConfigSheet`
- L268 `getActiveMonthFromName_`
- L280 `parseActivePeriod_`
- L291 `setActivePeriod`
- L308 `setupNewPeriod`
- L318 `getActiveMonth`
- L327 `parseTransactionDate_`
- L368 `normalizeTransactionDateKey_`
- L374 `validateTransactionDate`
- L386 `jsonResponse`
- L395 `withSourceReadAt_`
- L400 `doPost`
- L481 `doGet`
- L534 `normalizeIdentity_`
- L545 `normalizeIncomingRequest_`
- L574 `getIdempotencyLedgerSheet_`
- L601 `buildLedgerIndex_`
- L619 `mapIdempotencyRow_`
- L631 `findIdempotencyRecord_`
- L647 `appendIdempotencyRecord_`
- L660 `updateIdempotencyRecord_`
- L676 `identityMarker_`
- L683 `appendIdentityMarker_`
- L690 `readBackTransactionByIdentity_`
- L731 `readBackByRecord_`
- L746 `reconcileBatch_`
- L770 `identityPayloadMatches_`
- L777 `validateImportedItems_`
- L825 `getRequestStatus_`
- L846 `getTransactionStatus`
- L874 `buildStableStockSnapshot_`
- L905 `getPwaBootstrap`
- L953 `syncTransaction`
- L971 `addTransaction`
- L1133 `bulkTransaction`
- L1481 `normalizeEntityGroup_`
- L1496 `validateTransactionRequest_`
- L1531 `resolveKodeFromNama`
- L1572 `getRealLastDataRow`
- L1585 `findSafeEmptyRowAdaptively`
- L1612 `isRowEmpty`
- L1616 `shouldRetryWrite_`
- L1620 `verifyRowStillEmptyPath2`
- L1632 `isHoldReferenceAlreadyRealized_`
- L1651 `validateHoldReference_`
- L1670 `isDuplicate`
- L1688 `isDuplicateTransaction`
- L1707 `lookupMasterDataCached`
- L1711 `getMasterMap`
- L1720 `rebuildAndCacheMasterMap`
- L1763 `clearMasterCache`
- L1775 `clampStockToZero_`
- L1785 `diagnoseStockFormulaPatterns_`
- L1816 `isProtectedCell_`
- L1829 `wrapFormulaNonNegative_`
- L1842 `enforceNonNegativeStock_`
- L1868 `getStockByCode`
- L1930 `getAllStock`
- L2004 `getLowStock`
- L2016 `getStockoutRisk`
- L2086 `getTransactionHistory`
- L2138 `searchByName`
- L2154 `ensureOperationalHeaderLayout_`
- L2171 `styleOperationalHeader_`
- L2196 `applyTableBodyStyle_`
- L2207 `formatConfigSheet_`
- L2222 `formatSystemLogSheet_`
- L2239 `formatDailySnapshotsSheet_`
- L2257 `formatIdempotencyLedgerSheet_`
- L2274 `formatOperationalSheets_`
- L2284 `shortId_`
- L2291 `writeAuditLogSecure`
- L2311 `maybeArchiveAuditLog`
- L2329 `redactSensitiveString_`
- L2338 `sendErrorEmailWithCooldown`
- L2366 `sendErrorEmail`
- L2371 `getHeaderIndex`
- L2401 `getBahanBakuStockMap_`
- L2461 `applyBahanBakuStockSource_`
- L2471 `syncDivisionStockLightweight_`
- L2541 `removeChartByTitle_`
- L2561 `syncDivisionStock`
- L2667 `logDailySnapshot`
- L2697 `updateLastUpdateTimestamp`
- L2716 `stampVisibleUpdateTimestamp_`
- L2765 `readDivisionSheetUpdateTimestamp_`
- L2778 `getLastUpdateTimestamp`
- L2782 `classifyDashboardStock_`
- L2790 `nowWIB_`
- L2794 `readDashboardLiveSummary_`
- L2839 `getDashboardData`
- L2888 `getDashboard`
- L2889 `toNumber_`
- L2921 `percent_`
- L2922 `normalizeDivision_`
- L2923 `getVolumeSummaryThisWeek_`
- L2944 `getTodayActivity_`
- L2965 `normalizeDateKey_`
- L2973 `getSevenDayTrend_`
- L2986 `getPOStatus_`
- L3016 `diagnoseDashboard`
- L3045 `refreshAllData`
- L3053 `clearDashboardCharts_`
- L3067 `renderDivisionBarChart_`
- L3095 `refreshDashboard`
- L3168 `getPOTableConstants_`
- L3171 `generatePORecommendations`
- L3195 `getPOOverwriteGuard_`
- L3269 `writePORecommendations`
- L3316 `normalizePOItem_`
- L3336 `normalizePOItems_`
- L3343 `poPayloadDigest_`
- L3351 `poSheetMatchesItems_`
- L3378 `writePONumberRow5_`
- L3391 `writePurchaseOrder_`
- L3493 `updatePODateRow4`
- L3505 `clearPOTableData`
- L3510 `ensurePORowsCapacity_`
- L3515 `findPODataEndRow`
- L3526 `ensurePOHeader`
- L3536 `inspectPORangeProtection_`
- L3553 `rangesIntersect_`
- L3559 `analyzePORecommendations_`
- L3570 `formatPOTable_`
- L3591 `getSizeMapFromDivisiCS`
- L3622 `sendDailyStockReport`
- L3679 `getWeekKey_`
- L3688 `rolloverPOWeekIfNeeded_`
- L3723 `getPreviousPOStatus_`
- L3730 `weeklyPOAutomation`
- L3756 `emailQueueWriteApproved_`
- L3760 `emailQueueClaimKey_`
- L3770 `claimEmailQueuePayload_`
- L3788 `processEmailQueue`
- L3827 `installQueueTrigger`
- L3844 `onEdit`
- L3873 `markDataDirty_`
- L3878 `clearDataDirty_`
- L3882 `isDataDirty_`
- L3886 `maintenanceCleanup`
- L3923 `configureColdStorageDecember2026`
- L3941 `setupEnvironment`
- L4000 `generateRandomSecret`
- L4004 `resetApiSecret`
- L4016 `testAddTransaction`
- L4030 `testConnection`
- L4047 `sha256Short_`
- L4052 `setSyncVersions_`
- L4061 `getCachedSyncVersions_`
- L4066 `getHealthStatus_`
- L4081 `computeDeterministicVersions_`
- L4088 `getStockDelta`
- L4121 `formatPOPeriodDate_`
- L4126 `getPOPeriodBounds_`
- L4147 `getPOInfoFromHeader_`
- L4189 `normalizePONameKey_`
- L4193 `getPORequestStatus`
- L4206 `recordPOArrival`
- L4278 `buildPOItemArrivalPattern_`
- L4287 `canUsePONameFallback_`
- L4293 `hasPOIdentity_`
- L4303 `isExcludedPOArrivalDescription_`
- L4310 `resolvePOArrivalEntity_`
- L4323 `allocatePOArrivalQty_`
- L4335 `allocatePOArrivalUnassignedQty_`
- L4345 `getStatusPO`
- L4480 `dashboardClearPOArea_`
- L4488 `renderPOStatusBlock_`
- L4514 `renderPODonutChart_`
- L4527 `refreshDashboardPOSection_`
- L4561 `getCurrentSyncVersions_`
- L4569 `getSyncMetrics`
- L4575 `recordSyncMetric_`
- L4585 `getConnectionCircuitState_`
- L4593 `noteConnectionFailure_`
- L4597 `noteConnectionSuccess_`

## Top-level const arrow-function declarations detected

- L483 `params`
- L547 `source`
- L549 `payload`
- L748 `ids`
- L781 `raw`
- L1747 `key`
- L1853 `found`
- L1994 `key`
- L2059 `averageDailyOut`
- L2341 `bodyObj`
- L2343 `cooldownKey`
- L2344 `durableKey`
- L2350 `errStack`
- L2645 `count`
- L2681 `pct`
- L3071 `rows`
- L3239 `pending`
- L3302 `total`
- L3318 `source`
- L3354 `expected`
- L3520 `v`
- L3648 `pct`
- L4083 `rows`
- L4497 `visible`

## Required next analysis

1. Build caller/callee graph for all 182 declarations.
2. Identify every `SpreadsheetApp` read, write, insert, delete, format, protection, and range access.
3. Identify every `PropertiesService`, `CacheService`, `LockService`, `MailApp`, `GmailApp`, trigger, and external service use.
4. Classify each doPost/doGet action as read, write, admin, maintenance, or setup.
5. Compare this snapshot with the actual deployed Apps Script source and deployment version.
6. Reconcile all findings with the live FRONT/BACK spreadsheet manifest and formulas.

Do not change or deploy Apps Script from this inventory.
