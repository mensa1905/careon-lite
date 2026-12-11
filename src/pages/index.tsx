import type { ComponentType } from 'react'
import type { ScreenKey } from '../lib/types'
import { HomePage } from './Home'
import { BasicPage } from './Basic'
import { AssessPage } from './Assess'
import { AssessSummaryPage } from './AssessSummary'
import { CounselPage } from './Counsel'
import { PlanPage } from './Plan'
import { ResultPage } from './Result'
import { CarePage } from './Care'
import { CareDietPage } from './CareDiet'
import { CareOralPage } from './CareOral'
import { CareExcretionPage } from './CareExcretion'
import { CareBathPage } from './CareBath'
import { CarePositionPage } from './CarePosition'
import { CareNightPage } from './CareNight'
import { KitchenDailyPage } from './KitchenDaily'
import { NurseMedPage } from './NurseMed'
import { WoundCarePage } from './WoundCare'
import { VaccineManagePage } from './VaccineManage'
import { NurseClinicPage } from './NurseClinic'
import { NursePage } from './Nurse'
import { VitalPage } from './Vital'
import { MedsPage } from './Meds'
import { PressurePage } from './Pressure'
import { TherapyEvalPage } from './TherapyEval'
import { TherapyRecPage } from './TherapyRec'
import { ProgRecPage } from './ProgRec'
import { ProgPlanPage } from './ProgPlan'
import { MenuPage } from './MenuPage'
import { FacilityPage } from './Facility'
import { RatesPage } from './Rates'
import { RoomsPage } from './Rooms'
import { StaffPage } from './StaffPage'
import { CommitteePage } from './Committee'
import { ShiftPage } from './Shift'
import { EduPage } from './Edu'
import { HealthPage } from './Health'
import { StaffHealthSelfPage } from './StaffHealthSelf'
import { EvalItemsPage } from './EvalItems'
import { EvalPrepPage } from './EvalPrep'
import { SignCenterPage } from './SignCenter'
import { SignRequestPage } from './SignRequest'
import { PermSettingsPage } from './PermSettings'
import { OrgPage } from './Org'
import { OutingPage } from './Outing'
import { MinutesPage } from './Minutes'
import { ChecklistPage } from './Checklist'
import { CalcPage } from './Calc'
import { FinancePage } from './Finance'
import { AdmissionPage } from './Admission'
import { RightsPage } from './Rights'
import { BinderPage } from './Binder'
import { DisasterPage } from './Disaster'
import { AnnualPlanPage } from './AnnualPlan'
import { NewsletterPage } from './Newsletter'
import { AttendancePage } from './Attendance'
import { AnnualPage } from './Annual'
import { PressureTrendPage } from './PressureTrend'
import { PayrollPage } from './Payroll'
import { BillingPage } from './Billing'
import { ProgramOpsPage } from './ProgramOps'
import { BoardPage } from './Board'
import { ContagionPage, FoleyPage, MedDocsPage, NurseAssessPage, PressureWatchPage, VisitPage } from './NurseForms'
import { ClosingPage } from './Closing'
import { ApprovalPage } from './Approval'

const Checklist62 = () => <ChecklistPage screen="m-6-2" />
const Checklist63 = () => <ChecklistPage screen="m-6-3" />
const Checklist631 = () => <ChecklistPage screen="m-6-3-1" />
const Prog511 = () => <ProgramOpsPage screen="m-5-1-1" />
const Prog512 = () => <ProgramOpsPage screen="m-5-1-2" />
const Prog53 = () => <ProgramOpsPage screen="m-5-3" />
const Prog54 = () => <ProgramOpsPage screen="m-5-4" />
const Prog56 = () => <ProgramOpsPage screen="m-5-6" />
const Prog57 = () => <ProgramOpsPage screen="m-5-7" />
const Prog58 = () => <ProgramOpsPage screen="m-5-8" />
const Prog59 = () => <ProgramOpsPage screen="m-5-9" />
const Prog510 = () => <ProgramOpsPage screen="m-5-10" />

/* 1-1 개인 편철(정보관리)의 6단계 하부 메뉴 — 그 단계만 따로 연다 */
const Binder1 = () => <BinderPage part="contract" />
const Binder2 = () => <BinderPage part="cert" />
const Binder3 = () => <BinderPage part="pledges" />
const Binder4 = () => <BinderPage part="assess" />
const Binder5 = () => <BinderPage part="plan" />
const Binder6 = () => <BinderPage part="result" />

const Bill71 = () => <BillingPage screen="m-7-1" />
const Bill72 = () => <BillingPage screen="m-7-2" />
const Bill721 = () => <BillingPage screen="m-7-2-1" />
const Bill73 = () => <BillingPage screen="m-7-3" />
const Bill74 = () => <BillingPage screen="m-7-4" />
const Bill75 = () => <BillingPage screen="m-7-5" />
const Bill76 = () => <BillingPage screen="m-7-6" />
const Bill77 = () => <BillingPage screen="m-7-7" />
const Bill78 = () => <BillingPage screen="m-7-8" />
const Bill79 = () => <BillingPage screen="m-7-9" />

const Pay111 = () => <PayrollPage screen="m-11-1" />
const Pay112 = () => <PayrollPage screen="m-11-2" />
const Pay113 = () => <PayrollPage screen="m-11-3" />
const Pay114 = () => <PayrollPage screen="m-11-4" />
const Pay115 = () => <PayrollPage screen="m-11-5" />
const Pay116 = () => <PayrollPage screen="m-11-6" />

/* 3-4 간호통합사정 — 네 사정을 한 화면의 탭으로 열고, 하부 메뉴는 그 탭부터 연다 */
const NurseAssess1 = () => <NurseAssessPage part="fall" />
const NurseAssess2 = () => <NurseAssessPage part="braden" />
const NurseAssess3 = () => <NurseAssessPage part="cog" />
const NurseAssess4 = () => <NurseAssessPage part="need" />

export const PAGES: Record<ScreenKey, ComponentType> = {
  home: HomePage,
  binder: BinderPage,
  'binder-1': Binder1,
  'binder-2': Binder2,
  'binder-3': Binder3,
  'binder-4': Binder4,
  'binder-5': Binder5,
  'binder-6': Binder6,
  basic: BasicPage,
  'm-1-2': AssessSummaryPage,
  assess: AssessPage,
  counsel: CounselPage,
  plan: PlanPage,
  result: ResultPage,
  care: CarePage,
  'care-diet': CareDietPage,
  'care-oral': CareOralPage,
  'care-excretion': CareExcretionPage,
  'care-bath': CareBathPage,
  'care-position': CarePositionPage,
  'care-night': CareNightPage,
  'kitchen-daily': KitchenDailyPage,
  closing: ClosingPage,
  approval: ApprovalPage,
  'nurse-med': NurseMedPage,
  'nurse-clinic': NurseClinicPage,
  'nurse-visit': NurseClinicPage,
  nurse: NursePage,
  'm-2-1-2': VitalPage,
  'm-3-2': PressurePage,
  'm-3-9': MedsPage,
  'm-1-5': OutingPage,
  admit: AdmissionPage,
  therEval: TherapyEvalPage,
  therRec: TherapyRecPage,
  progRec: ProgRecPage,
  progPlan: ProgPlanPage,
  'm-5-1-1': Prog511,
  'm-5-1-2': Prog512,
  'm-5-3': Prog53,
  'm-5-4': Prog54,
  'm-5-6': Prog56,
  'm-5-7': Prog57,
  'm-5-8': Prog58,
  'm-5-9': Prog59,
  'm-5-10': Prog510,
  menu: MenuPage,
  facility: FacilityPage,
  staff: StaffPage,
  committee: CommitteePage,
  shift: ShiftPage,
  edu: EduPage,
  'm-8-5': MinutesPage,
  'm-8-8': HealthPage,
  'staff-health': StaffHealthSelfPage,
  'm-9-1': OrgPage,
  'm-9-2': RoomsPage,
  'm-9-3': RatesPage,
  'm-6-2': Checklist62,
  'm-6-3': Checklist63,
  'm-6-3-1': Checklist631,
  'm-6-5': RightsPage,
  'm-6-6': DisasterPage,
  'm-8-3': AnnualPlanPage,
  'm-1-6': NewsletterPage,
  'm-1-7': AnnualPage,
  'm-3-3': PressureTrendPage,
  'm-8-4': AttendancePage,
  'm-10-4': BoardPage,
  'm-7-1': Bill71,
  'm-7-2': Bill72,
  'm-7-2-1': Bill721,
  'm-7-3': Bill73,
  'm-7-4': Bill74,
  'm-7-5': Bill75,
  'm-7-6': Bill76,
  'm-7-7': Bill77,
  'm-7-8': Bill78,
  'm-7-9': Bill79,
  'm-7-10': CalcPage,
  'm-12-1': FinancePage,
  'm-11-1': Pay111,
  'm-11-2': Pay112,
  'm-11-3': Pay113,
  'm-11-4': Pay114,
  'm-11-5': Pay115,
  'm-11-6': Pay116,
  evalItems: EvalItemsPage,
  evalPrep: EvalPrepPage,
  sign: SignCenterPage,
  signreq: SignRequestPage,
  perms: PermSettingsPage,
  /* 3-3 ~ 3-9 간호 원본 서식 */
  'nurse-contagion': ContagionPage,
  'nurse-meddocs': MedDocsPage,
  'nurse-assess': NurseAssessPage,
  'nurse-fall': NurseAssess1,
  'nurse-braden': NurseAssess2,
  'nurse-cog': NurseAssess3,
  'nurse-need': NurseAssess4,
  'nurse-pressure': PressureWatchPage,
  'nurse-foley': FoleyPage,
  'nurse-wound': WoundCarePage,
  'nurse-vaccine': VaccineManagePage,
}
