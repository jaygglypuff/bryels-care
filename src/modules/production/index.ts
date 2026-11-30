import "server-only";

/** Public API of the production module. Other modules import only from here. */
export { createBatch, startBatch, type CreateBatchInput } from "./batches";
export {
  listBatches,
  getBatchRecord,
  usableLotsForBatch,
  checkerOptions,
  approvedFormulaOptions,
  listProducts,
  progressLabel,
  type BatchListRow,
  type BatchRecord,
  type LotOption,
} from "./queries";
export { BATCH_STATUSES, BATCH_TRANSITIONS, canTransition, transitionBatch, isBatchStatus, type BatchStatus } from "./state";
export { type FormulaSnapshot, manilaToday, addDays, CHECKER_PERMISSION, isWeighingStep } from "./shared";

// Wave 2 W2B: batch execution (US-3-09..13)
export { STEP_STATUSES, STEP_TRANSITIONS, canStepTransition, checkStep, returnStep, eligibleSigners, checkPermission, performPermission, type StepStatus } from "./execution";
export { registerExecutionHooks, resetExecutionHooks, DEVIATION_UNAVAILABLE, type ExecutionHooks, type OpenDeviationInput, type DeviationKind, type InProcessQcStatus } from "./execution-hooks";
export { submitChecklist, type ClearanceAnswer, type SubmitChecklistInput } from "./line-clearance";
export { attachStepPhoto } from "./step-photos";
export { recordDispense, recordNoneNeeded, undoNoneNeeded, checkDispense, checkDispenses, voidDispense, returnDispense, toleranceRange, toBaseQty, lineJudge, type DispenseInput } from "./dispensing";
export { checkerQueue, checksWaitingCount, type CheckCard, type CheckerQueue, type WeighingToCheck } from "./checker-queue";
export { CHECKS_HREF } from "./checks-href";
export { plainNumber, weighUnitFor, inWeighUnit, outOfRangeSentence, missingReadingSentence, rangeWords, CORRECTION_REASONS, correctionReasonText } from "./floor-words";
export { recordReading, selectEquipment, approveStepException, evaluateReading, limitsLabel } from "./process";
export { startStep, completeStep, type CompleteStepInput } from "./steps";
export { issuePackaging, countPackaging } from "./packaging";
export { printBatchLabels, packagingLinesOf, type PackagingLineView } from "./packaging-flow";
export { isPackagingKind, perPieceSetup, expectedPieces, perPieceQty } from "./packaging-lines";
// ADR-080 G3: Finish batch (one transaction over the yield, rejects, packaging and hold-area bodies).
export { finishBatch, getFinishView, defaultHoldLocation, type FinishBatchInput, type FinishReject, type FinishPackaging, type FinishView } from "./finish";
export { askFinishCheck, confirmFinishCheck, returnFinishCheck, withdrawFinishCheck, finishCheckOf, finishCheckFacts, FINISH_CHECK_MACHINE, type FinishCheckState, type FinishCheckSummary } from "./finish-check";
export { recordYield, approveYield, recordScrapRework, decideScrapRework } from "./yield";
export { postBatchToQuarantine, quarantineLocations, transferBlockers, type PostToQuarantineInput } from "./output";
export { getBatchExecution, batchSiteId, equipmentOptions, packagingLotOptions, signerOptions, type BatchExecution, type ExecStep } from "./execution-queries";
// Wave 2 W2D: BMR documents, closure and controlled reopen/amend, hybrid paper pages (E-3-06).
export { buildBmrDataset, generateBmr, generateBmrInTx, bmrPrintView, bmrPrintTitle, bmrDocuments, bmrWatermark, BMR_WORKING_COPY_WATERMARK, BMR_WORKING_COPY_STATES, BMR_KIND, PAPER_PAGE_KIND, type BmrPrintView } from "./bmr";
export {
  closeBatch,
  closureChecks,
  autoCloseReleasedBatch,
  requestReopen,
  decideReopen,
  withdrawReopen,
  recordAmendment,
  getClosureView,
  canOpenClosure,
  CLOSURE_PAGE_PERMISSIONS,
  BATCH_REOPEN_POLICY,
  REOPEN_TRANSITIONS,
  type ClosureView,
  type ClosureCheck,
  type ReopenInput,
  type AmendmentInput,
} from "./closure";
export {
  issuePaperPage,
  attachPaperScan,
  reviewPaperRecord,
  voidPaperPage,
  paperRecordBlockers,
  assertPaperRecordsReviewed,
  listPaperRecords,
  paperScanDownloadUrl,
  redeemPaperScan,
  PAPER_STATUS_TRANSITIONS,
  NEVER_PAPER_ONLY_STEP_KINDS,
} from "./bmr-paper";
// ADR-134: the paper batch record pack (print with no internet) and "Enter from the paper record".
export { issuePaperPack, paperPackForDevice, upcomingPaperPacks, paperPackSummary, voidUnusedPackPages, PACK_DAYS_AHEAD, PAPER_OUTAGE_NOTE, type PaperPackForDevice, type UpcomingPaperPack } from "./paper-pack";
export { enterWeighingFromPaper, enterStepFromPaper, paperEntryView, OUTAGE_REASONS, type PaperEntryView, type PaperFactsInput } from "./paper-entry";
export { bmrLineClearanceChecks, bmrProcessReadings, bmrEquipmentUses, bmrYieldRecord, bmrBatchOutputs, bmrInspections, bmrDeviations, openDeviationNumbers } from "./bmr-sources";
// Wave 2 W2A: work orders, batch creation from work orders, staging by scan (US-3-05..08)
export {
  createWorkOrder,
  editWorkOrder,
  planWorkOrder,
  releaseWorkOrder,
  reserveWorkOrderShortages,
  cancelWorkOrder,
  endWorkOrderEarly,
  createBatchFromWorkOrder,
  syncWorkOrderProgress,
  workOrderInputSchema,
  type WorkOrderInput,
} from "./work-orders";
export { WORK_ORDER_STATUSES, WORK_ORDER_TRANSITIONS, canWorkOrderTransition, type WorkOrderStatus } from "./work-orders-state";
export { listWorkOrders, getWorkOrder, workOrderFormOptions, type WorkOrderListRow, type WorkOrderDetail, type WorkOrderFilter } from "./work-orders-queries";
export { workOrderRequirements, type Shortage } from "./work-orders-reserve";
export { stageMaterial, releaseBatchStagingReservations, getStagingView, listBatchesToStage, canSeeStaging, type StageInput } from "./staging";
export { generateBatchSheet, batchSheetData, batchSheets, type BatchSheetKind } from "./staging-documents";
// ADR-074 (S2) + ADR-080 (G1): one production order (work order + batches) with status v2, one next action, one-step approve and a daily log.
export {
  PRODUCTION_ORDER_STATUSES,
  PRODUCTION_ORDER_LABEL,
  PRODUCTION_ORDER_CHIP,
  PRODUCTION_ORDER_STEPS,
  OPEN_STATUSES,
  productionOrderStatus,
  batchStatusView,
  progressSteps,
  isLate,
  piecesText,
  pieceWord,
  shortDay,
  type ProductionOrderStatus,
  type ProductionOrderStatusView,
  type BatchFact,
} from "./production-order-status";
export { productionOrderActions, batchNextAction, type NextAction } from "./production-order-next";
export {
  assignProductionOrder,
  assigneeChoices,
  createProductionOrder,
  approveProductionOrder,
  getProductionOrder,
  productionOrderChoicesWords,
  workOrderChoicesWords,
  listProductionOrders,
  listProductionOrderBoard,
  loadBatchFacts,
  batchStepWord,
  shortageLines,
  salesOrderShortfalls,
  makeForSalesLine,
  askPlannerToMake,
  askToMakeKey,
  customerOrdersShort,
  type ShortCustomerLine,
  productionOrdersForSalesOrder,
  orderCanShipFrom,
  earlierOrdersNeedingSameStock,
  type EarlierOrder,
  MAKE_FOR_SALES_STATUSES,
  batchPlanWords,
  type ProductionOrderInput,
  type ProductionOrderView,
  type ProductionOrderRow,
  type ApproveResult,
  type MakeForLine,
} from "./production-orders";
export { productionOrderApprovalVerdicts, notifyProductionOrderApprovers, neededByWord, PRODUCTION_ORDER_APPROVAL_KIND } from "./production-order-approvals";
export { batchLogCounts } from "./daily-log";
export { addDailyLog, correctDailyLog, listDailyLogs, listSiteDailyLogs, defectSummary, defectTypes, type DailyLogEntryInput, type DailyLogRow, type DefectSummary, type DefectSummaryRow, type SiteDailyLog } from "./daily-log";
export {
  buildProductionPlan,
  approveProductionPlan,
  closeProductionPlan,
  convertPlanLine,
  setMinStock,
  listProductionPlans,
  getProductionPlan,
  planningOverview,
  demandSnapshot,
  PLAN_TRANSITIONS,
  type ProductionPlanDetail,
} from "./planning";
// ADR-080 stage G2: Materials list, Weigh cards, Step cards, curing (production flow v2, slices V2-3..V2-5).
export { getMaterialsList, confirmPicked, canTickMaterials, type MaterialsListView, type MaterialsListLine, type PickInput, type PickResult } from "./materials-list";
export { getWeighView, methodCard, type WeighView } from "./weigh-cards";
export { getStepCard, stepDone, STEP_CARD_MAX_FIELDS, type StepCardView, type StepDoneInput, type StepDoneResult } from "./step-cards";
export {
  batchFlowFacts,
  getBatchFlowFacts,
  orderBatchFacts,
  nextBatchScreen,
  currentStepOf,
  batchExpiryDates,
  mixingDateOf,
  waitLabel,
  flowPath,
  WAIT_STEP_KINDS,
  type BatchFlowFacts,
  type CurrentStepFacts,
  type NextScreen,
  type PickProgress,
} from "./flow-facts";
// One path for production work (2026-10-31): every "do work" link is a flow screen.
export { NO_ORDER_SEGMENT, flowHref, continueHref, finishHref, qualityCheckHref, batchRecordHref, flowBackHref, firstStepNo, isOldWorkspaceHref, type FlowScreen } from "./flow-paths";
export { remindCuringReady, dueWaits } from "./curing";
export { confirmLot } from "./dispensing";
// UX review (operators): one task per batch the user can act on now or soon, with or without an order.
export { myFloorTasks, floorTaskCounts, waitingWords, type FloorTask, type FloorTaskKind } from "./floor-tasks";
// ADR-084: the production floor TV ("Floor screen", docs/FLOOR_DISPLAY.md).
export { getFloorDisplay, FLOOR_MAX_MAKING, FLOOR_MAX_NEXT, type FloorDisplay, type FloorMakingCard, type FloorNextRow, type FloorTone } from "./floor-display";
// UX re-audit 2026-11-01 (ADR-105): plain step names and the batch record timeline in words.
export { plainWords } from "./plain-words";
export { auditSentence, batchStateWord, orderStateWord, ownerOverrideDoing, ownerOverrideSentence, plainReason, wordsFromKey, type RecordLabels } from "./record-words";
export { materialsSummary, type MaterialsSummary } from "./materials-summary";
// ADR-104 §1: another lot / another ingredient at weighing (material-swaps.ts).
export {
  LOT_CHANGE_REASONS,
  LOT_CHANGE_REASON_CODES,
  MATERIAL_SUBSTITUTION_APPROVAL_KIND,
  alternativesForLine,
  batchMaterialChanges,
  decideMaterialSubstitution,
  isQaApproverAt,
  materialChangeSentence,
  materialSubstitutionApprovalVerdicts,
  materialSubstitutionCandidates,
  otherLotOptions,
  requestMaterialSubstitution,
  substituteMaterialOptions,
  substitutionRequestsOf,
  useAnotherLot,
  useApprovedAlternative,
  withdrawMaterialSubstitution,
  type BatchMaterialChange,
  type LotChangeReason,
  type OtherLotOption,
} from "./material-swaps";
export { QA_CORRECTION_REOPEN_FROM, reopenBatchForQaCorrection } from "./closure";
export { amountWords, offPlanWarning, pickPlan, weighProposal, type PickLot, type PickPlan, type PickStep } from "./pick-plan";
// ADR-104 §5: batches over several days.
export { stopForToday, lastPauses, pauseOfBatch, continueTitle, dayNumber, packedOverDays, startedWords, type LastPause, type StopForTodayInput } from "./batch-days";
export { changeLotInTx } from "./material-swaps";
// ADR-104 §2 and §4: box labels and the batch plan.
export { largestBatchFor, largestBatchesForForm, MIXING_EQUIPMENT_KINDS, type LargestBatch } from "./batch-plan-facts";
export { plannedBatchSizesG } from "./work-orders";
export { batchBoxInfo, batchBoxInfoFor, planBatchBoxes, batchBoxPrintJobs, currentBoxPlan, leftOverWrappers, returnLeftOverWrappers, BOX_LABEL_KIND, type BatchBoxInfo, type PlanBoxesResult, type LeftOverWrapper } from "./batch-boxes";
export { floorCheckNext, productionOrderNext, batchQaNext } from "./next-approver"; // docs/NEXT_APPROVER.md
export { siteOrderCover, comingStock, COVER_ORDER_STATUSES, type SiteOrderCover, type CoverOrderMeta } from "./order-cover";
export { MADE_FOR, MADE_FOR_WORDS, madeForText, isMadeFor, type MadeFor } from "./made-for"; // ADR-138
export { coverOrders, comingWords, canShipFrom, type CanShipFrom, type ComingSource, type ComingKind, type LineCover, type OrderCoverResult, type OrderCoverState } from "./order-cover-rule";
