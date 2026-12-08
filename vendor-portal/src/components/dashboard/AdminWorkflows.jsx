import React, { useState, useEffect } from 'react';
import axios from 'axios';
import Button from '../common/Button';
import SecureDocumentViewer from '../common/SecureDocumentViewer';
import { useAccess } from '../../access/useAccess';
import { fmtMoney, fmtDate, StatusPill, SapNumbers, LinesTable, FileLinks } from './serviceEntryShared';
import PageHeader from '../common/PageHeader';
import MaterialMappingVerificationModal from './MaterialMappingVerificationModal';
import Masked from './Masked';
import { formatAsnNumber } from '../../utils/formatters';
import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';

// Certificate expiry is no longer blocked at upload (a vendor can submit with an expired
// certificate on file) — the approver sees it flagged here instead, at review time. Every expiry
// field's key ends in "Expiry" (isoExpiry, iso14001Expiry, asExpiry, nadcapExpiry, ...; see
// SupplierDocumentConfig.java), so that's enough to spot one without the backend tagging it.
// "Entity Details" (both the list table's column and the review modal's summary box) is a
// free-text field the in-app "create a request" form fills in by hand — nothing backend_java
// submits through POST /api/requests (vendor_registration, vendor_change_request,
// service_entry_sheet, ...) ever sets it, since the API's RequestCreate schema has no such field
// at all. Falls back to a type-specific summary built from request_metadata (which those
// submissions do carry) instead of leaving the box blank.
// Which process a request belongs to, for the employee Requests screen's tabs -- ASN is split
// out of gate_entry_approval (same detection the Entity Details column already uses) since it's
// its own thing from an approver's point of view, even though it rides the same workflow.
const PROCESS_TABS = [
  { key: 'purchase_requisition', label: 'Purchase Requisitions' },
  { key: 'service_entry_sheet', label: 'Service Entry Sheets' },
  { key: 'asn', label: 'ASN' },
  { key: 'gate_entry_approval', label: 'Gate Entry' },
  { key: 'vendor_registration', label: 'Supplier Onboarding' },
  { key: 'vendor_change_request', label: 'Vendor Change Requests' },
];

const processKeyFor = (req) => {
  if (req.request_type === 'gate_entry_approval' || req.workflow_id === 17) {
    return 'gate_entry_approval';
  }
  return req.request_type || 'other';
};

const entityDetailsFor = (req) => {
  if (req.entity_details) return req.entity_details;
  const m = req.request_metadata || {};
  if (req.request_type === 'gate_entry_approval' || req.workflow_id === 17) {
    const asn = m.asn_number || m.asnNumber;
    return `Gate Entry: ${asn ? formatAsnNumber(asn) : (m.gateEntryId ? 'GE-' + m.gateEntryId : 'Consignment')}`;
  }
  if (m.prId) return `PR: ${m.prId}`;
  if (m.prNumber) return `PR: ${m.prNumber}`;
  if (m.asn_number || m.asnNumber) return `ASN: ${formatAsnNumber(m.asn_number || m.asnNumber)}`;
  if (req.request_type === 'service_entry_sheet') return `Service PO ${m.poNumber || '—'} — ${m.vendorName || 'vendor'}`;
  if (req.request_type === 'vendor_registration') return m.vendorName ? `${m.vendorName} (Supplier onboarding)` : '';
  if (req.request_type === 'vendor_change_request') return m.vendorName ? `${m.vendorName} (Change request)` : '';
  if (m.vendorName) return `Vendor: ${m.vendorName}`;
  if (m.poNumber) return `PO: ${m.poNumber}`;
  if (req.title && req.title.includes('for:')) {
    return req.title.split('for:')[1].trim();
  }
  return req.description || '';
};

const isExpiredDocField = (f) => {
  if (!f.key || !f.key.endsWith('Expiry') || !f.value) return false;
  const d = new Date(f.value);
  return !isNaN(d) && d < new Date(new Date().toDateString());
};

const AdminWorkflows = ({ subTab = 'wf_dashboard', onNavigate, onBack }) => {
  const access = useAccess();
  const currentUserInfo = JSON.parse(localStorage.getItem('user_data') || '{"userId": 1, "firstName": "Admin", "lastName": "User", "email": "admin@company.com", "role": "admin"}');
  const userRole = String(currentUserInfo?.role || '').toUpperCase();
  const isEmployee = (userRole === 'EMPLOYEE' || userRole === 'PURCHASE_DEPT' || userRole === 'SUBMITTER' || userRole === 'APPROVER');

  const currentTab = isEmployee ? 'wf_requests' : (subTab.startsWith('wf_') ? subTab : `wf_${subTab}`);

  const [loading, setLoading] = useState(false);
  const [workflows, setWorkflows] = useState([]);
  const [groups, setGroups] = useState([]);
  const [users, setUsers] = useState([]);
  const [requests, setRequests] = useState([]);
  const [activityLogs, setActivityLogs] = useState([]);

  // Modals & form states
  const [showWfModal, setShowWfModal] = useState(false);
  const [editingWfId, setEditingWfId] = useState(null);
  const [wfName, setWfName] = useState('');
  const [wfDesc, setWfDesc] = useState('');
  const [wfType, setWfType] = useState('approval');
  const [wfNotif, setWfNotif] = useState('email');
  const [wfRejectBehavior, setWfRejectBehavior] = useState('stop');
  const [wfEscalateHours, setWfEscalateHours] = useState(24);
  const [wfThreshold, setWfThreshold] = useState('');
  const [wfConditions, setWfConditions] = useState('');
  const [wfStages, setWfStages] = useState([]);

  // Request modal states
  const [showReqModal, setShowReqModal] = useState(false);
  const [reqTitle, setReqTitle] = useState('');
  const [reqWfId, setReqWfId] = useState('');
  const [reqEntity, setReqEntity] = useState('');
  const [reqAmount, setReqAmount] = useState('');
  const [reqContext, setReqContext] = useState('');

  // Group modal states
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [activeGroupMemberSearch, setActiveGroupMemberSearch] = useState({});

  // Request Details Modal
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [reviewDetails, setReviewDetails] = useState(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [actionComment, setActionComment] = useState('');
  const [actionError, setActionError] = useState('');
  const [mappingWorkflowRequest, setMappingWorkflowRequest] = useState(null);
  // Per-company document type picks, e.g. { '1000': ['ZNB', 'ZSC'], '2000': ['ZFNB'] } — replaces
  // the old flat vendorCategory (Product/Service/Scheduling agreement/Sub-contracting) pick.
  const VENDOR_COMPANY_CODES = ['1000', '2000'];
  // Fixed display order — same sequence for both companies regardless of which order the codes
  // happen to come back from the API in, or which of the two companies has more/fewer types.
  const VENDOR_TYPE_ORDER = ['PRODUCTS', 'SERVICE', 'SUBCONTRACTING', 'SCHEDULING_AGREEMENT'];
  // Document type classification -> the "Vendor Type" label shown for it. Raw Material and
  // Capital Expenditure are never shown as their own names — there's no dedicated tile for either
  // on the vendor dashboard (see DashboardHome's CLASSIFICATION_TILES fallback), so here a code
  // classified as one of those is folded into Product instead (Capital Expenditure is a
  // product-side concept, e.g. equipment purchases, not a service).
  const VENDOR_TYPE_LABELS = {
    PRODUCTS: 'Product',
    SUBCONTRACTING: 'Subcontracting',
    SCHEDULING_AGREEMENT: 'Scheduling Agreement',
    SERVICE: 'Service',
  };
  const DISPLAY_GROUPS_FOR_CLASSIFICATION = {
    PRODUCTS: ['PRODUCTS'],
    SERVICE: ['SERVICE'],
    SUBCONTRACTING: ['SUBCONTRACTING'],
    SCHEDULING_AGREEMENT: ['SCHEDULING_AGREEMENT'],
    RAW_MATERIAL: ['PRODUCTS'],
    CAPITAL_EXPENDITURE: ['PRODUCTS'],
  };
  const displayGroupsFor = (classification) => DISPLAY_GROUPS_FOR_CLASSIFICATION[classification] || (classification ? [classification] : []);
  const vendorTypeLabel = (classification) => VENDOR_TYPE_LABELS[classification] || null;
  const [vendorDocTypeMenu, setVendorDocTypeMenu] = useState({}); // companyCode -> [{code, description, classification}]
  const [companyNames, setCompanyNames] = useState({}); // companyCode -> companyName
  const companyLabel = (cc) => companyNames[cc] || cc;
  const [vendorDocTypeChoice, setVendorDocTypeChoice] = useState({});
  const [vendorCategoryError, setVendorCategoryError] = useState('');
  const [decidingCategory, setDecidingCategory] = useState(false);
  // Multiselect withholding-tax-key dropdown, shown whenever Service is picked for the company a
  // team is currently deciding — saved (comma-joined) on every Service-classified row for that
  // company (see SupplierRegistrationService.setVendorDocumentTypes). A vendor can fall under
  // more than one section. Codes + labels sourced from SAP's V_T059Z withholding tax code master
  // ("TDS sections.xlsx") -- must match WITHHOLDING_TAX_KEYS on the backend.
  const WITHHOLDING_TAX_KEYS = [
    { code: '194A', label: '194A — Interest' },
    { code: '194C', label: '194C — Contractors' },
    { code: '194D', label: '194D — Insurance Commission' },
    { code: '194H', label: '194H — Commission' },
    { code: '194I', label: '194I — Rent' },
    { code: '194J', label: '194J — Professional / Technical Services' },
    { code: '194Q', label: '194Q — Purchase of Goods' },
    { code: '195', label: '195 — Payment to Non-Residents' },
  ];
  const [withholdingTaxKeys, setWithholdingTaxKeys] = useState([]);
  // Onboarding question ids for "Are you exempted from TDS?" and its conditional file-upload
  // follow-up -- set by direct SQL insert into Form Studio's `questions` table (see the vendor
  // onboarding TDS plan). The backend doesn't need these ids; it only needs the approver's final
  // yes/no decision below. IMPORTANT: if those two questions are ever deleted and recreated
  // through the Questionnaire Builder (rather than edited in place), their ids change and these
  // constants must be updated to match.
  const TDS_EXEMPT_QUESTION_ID = 107;
  const TDS_EXEMPT_FILE_QUESTION_ID = 108;
  const tdsExemptAnswer = (reviewDetails?.dynamicAnswers || []).find((a) => a.questionId === TDS_EXEMPT_QUESTION_ID);
  const tdsExemptClaimed = (tdsExemptAnswer?.selectedLabels || []).some((l) => String(l).trim().toLowerCase() === 'yes');
  const tdsExemptFileUrl = (reviewDetails?.dynamicAnswers || []).find((a) => a.questionId === TDS_EXEMPT_FILE_QUESTION_ID)?.previewUrl;
  // undefined = not yet decided this session; 'approved' hides the TDS-section dropdown and
  // records no-TDS; 'rejected' falls through to the normal dropdown below, inline, same screen.
  const [tdsExemptDecision, setTdsExemptDecision] = useState(undefined);
  // The Approval Manager's own pick — which company team(s) to route this vendor to (see
  // SupplierRegistrationService.setCompanyRouting). Separate from vendorDocTypeChoice below,
  // which is now the company team's own Product/Service/etc. pick for just their own company.
  const [routingCompanyCodes, setRoutingCompanyCodes] = useState([]);
  const companyHasServiceSelected = (cc) => (vendorDocTypeChoice[cc] || []).some((code) => {
    const dt = (vendorDocTypeMenu[cc] || []).find((d) => d.code === code);
    return dt && displayGroupsFor(dt.classification).includes('SERVICE');
  });
  // Which stage of the new 3-stage vendor_registration flow is currently pending, derived from
  // pending_group_name (see the WorkFlow-side group names set up when the workflow was built).
  // Falls back to the old "decide for every company at once" behavior for anything that doesn't
  // match one of these three names, e.g. an in-flight request still running under the old
  // single-stage config it was submitted under.
  const pendingGroupName = selectedRequest?.pending_group_name;
  const isApprovalManagerStage = pendingGroupName === 'Approval Manager';
  const teamCompanyCode = pendingGroupName === 'Ankit Aerospace Approval Team' ? '1000'
    : pendingGroupName === 'Ankit Fasteners Approval Team' ? '2000'
    : null;

  const handleViewRequest = (req) => {
    // Intercept Workflow ID 15 (ASN Mapping) or Workflow ID 16 (Quotations Mapping)
    if (
      req.workflow_id === 15 || 
      req.workflow_id === 16 || 
      (req.workflow_name && (
        String(req.workflow_name).toLowerCase().includes("asn mapping") ||
        String(req.workflow_name).toLowerCase().includes("quotation")
      ))
    ) {
      setMappingWorkflowRequest(req);
    } else {
      setSelectedRequest(req);
    }
  };

  // Requests Filter state
  const [requestFilter, setRequestFilter] = useState('pending');
  const [processFilter, setProcessFilter] = useState('all');
  const dateFilter = useDateRangeFilter();

  // Email Action processing states
  const [emailToken, setEmailToken] = useState('');
  const [emailProcessingState, setEmailProcessingState] = useState('idle'); // 'idle' | 'loading' | 'success' | 'error'
  const [emailActionResult, setEmailActionResult] = useState(null);
  const [emailActionError, setEmailActionError] = useState('');

  // Settings / OOO states
  const [oooUntil, setOooUntil] = useState('');
  const [delegateId, setDelegateId] = useState('');
  const [savingOoo, setSavingOoo] = useState(false);
  const [saToEmails, setSaToEmails] = useState('');
  const [saSubject, setSaSubject] = useState('');
  const [saMessage, setSaMessage] = useState('');
  const [saContext, setSaContext] = useState('');
  const [saInterval, setSaInterval] = useState('');
  const [saMaxReminders, setSaMaxReminders] = useState('');
  const [activeBroadcasts, setActiveBroadcasts] = useState([]);

  // Retrieve current user details
  const currentUser = JSON.parse(localStorage.getItem('user_data') || '{"userId": 1, "firstName": "Admin", "lastName": "User", "email": "admin@company.com", "role": "admin"}');
  // LoginResponse serializes the logged-in user's id as `userId`, not `id` — see AuthController.java.
  const userId = currentUser.userId || 1;

  // Mock Fallbacks
  const mockWorkflows = [
    {
      id: 101,
      name: 'Vendor Onboarding Verification',
      description: 'Triggered when a new vendor submits compliance and registration documents.',
      type: 'approval',
      is_active: true,
      notification_channel: 'email',
      rejection_behavior: 'stop',
      escalation_hours: 24,
      updated_at: new Date().toISOString(),
      stages: [
        { name: 'Compliance Review', type: 'approval', approver_group_id: 201, voting_rule: 'any', sla_hours: 48, is_optional: false, instructions: 'Verify PAN, GST and bank details.' },
        { name: 'Procurement Signoff', type: 'signature', approver_group_id: 202, voting_rule: 'all', sla_hours: 24, is_optional: false, instructions: 'Confirm alignment with business requirements.' }
      ]
    },
    {
      id: 102,
      name: 'Purchase Requisition SLA Flow',
      description: 'Standard multi-stage review for internal PR requests above threshold.',
      type: 'approval',
      is_active: true,
      notification_channel: 'email',
      rejection_behavior: 'stop',
      escalation_hours: 12,
      updated_at: new Date().toISOString(),
      stages: [
        { name: 'Finance Audit', type: 'approval', approver_group_id: 203, voting_rule: 'any', sla_hours: 24, is_optional: false, instructions: 'Review budget allocations.' }
      ]
    }
  ];

  const mockGroups = [
    {
      id: 201,
      name: 'Compliance Auditors',
      role: 'Verify legal documents',
      members: [
        { id: 2, name: 'Sarah Connor', email: 'sarah.c@company.com', sequential_order: 1 },
        { id: 3, name: 'John Smith', email: 'john.smith@company.com', sequential_order: 2 }
      ]
    },
    {
      id: 202,
      name: 'Procurement Heads',
      role: 'Authorize final vendor onboarding',
      members: [
        { id: 4, name: 'David Miller', email: 'david.m@company.com', sequential_order: 1 },
        { id: 5, name: 'Karan Prasad', email: 'karan.p@company.com', sequential_order: 1 }
      ]
    },
    {
      id: 203,
      name: 'Finance Approvers',
      role: 'Budget audit and allocation checks',
      members: [
        { id: 6, name: 'Elena Rostova', email: 'elena.r@company.com', sequential_order: 1 }
      ]
    }
  ];

  const mockUsers = [
    { id: 1, firstName: 'Admin', lastName: 'User', email: 'admin@company.com', role: 'admin' },
    { id: 2, firstName: 'Sarah', lastName: 'Connor', email: 'sarah.c@company.com', role: 'auditor' },
    { id: 3, firstName: 'John', lastName: 'Smith', email: 'john.smith@company.com', role: 'auditor' },
    { id: 4, firstName: 'David', lastName: 'Miller', email: 'david.m@company.com', role: 'procurement' },
    { id: 5, firstName: 'Karan', lastName: 'Prasad', email: 'karan.p@company.com', role: 'procurement' },
    { id: 6, firstName: 'Elena', lastName: 'Rostova', email: 'elena.r@company.com', role: 'finance' }
  ];

  const mockRequests = [
    {
      id: 4001,
      title: 'Stellar Forgings Pvt Ltd Onboarding',
      workflow_name: 'Vendor Onboarding Verification',
      workflow_id: 101,
      entity_details: 'Stellar Forgings Pvt Ltd (Supplier Onboarding)',
      current_stage: 0,
      status: 'pending',
      pending_group_name: 'Compliance Auditors',
      submitted_at: new Date(Date.now() - 4 * 3600000).toISOString(),
      history: [
        { user_name: 'System Engine', action: 'initiated', comment: 'Onboarding request created.', created_at: new Date(Date.now() - 4 * 3600000).toISOString() }
      ],
      stages: [
        { name: 'Compliance Review', approver_group_id: 201 },
        { name: 'Procurement Signoff', approver_group_id: 202 }
      ]
    },
    {
      id: 4002,
      title: 'Titanium Alloys - PR Review',
      workflow_name: 'Purchase Requisition SLA Flow',
      workflow_id: 102,
      entity_details: 'PR #90302 - High Grade Titanium Rods',
      current_stage: 1,
      status: 'approved',
      pending_group_name: 'Completed',
      submitted_at: new Date(Date.now() - 24 * 3600000).toISOString(),
      history: [
        { user_name: 'System Engine', action: 'initiated', comment: 'PR submitted.', created_at: new Date(Date.now() - 24 * 3600000).toISOString() },
        { user_name: 'Elena Rostova', action: 'approved', comment: 'Budget cleared.', created_at: new Date(Date.now() - 20 * 3600000).toISOString() }
      ],
      stages: [
        { name: 'Finance Audit', approver_group_id: 203 }
      ]
    }
  ];

  const mockBroadcasts = [
    { id: 501, subject: 'Weekly Compliance Reminder', to_emails: ['audits@aequm.com'], reminder_interval_hours: 168, reminders_sent: 4, max_reminders: 10 }
  ];

  // Sync state with localStorage to support client-side interactive flow
  const loadStateFromLocalStorage = () => {
    if (!localStorage.getItem('workflows_list')) {
      localStorage.setItem('workflows_list', JSON.stringify(mockWorkflows));
    }
    if (!localStorage.getItem('workflows_groups')) {
      localStorage.setItem('workflows_groups', JSON.stringify(mockGroups));
    }
    if (!localStorage.getItem('workflows_users')) {
      localStorage.setItem('workflows_users', JSON.stringify(mockUsers));
    }
    if (!localStorage.getItem('workflows_requests')) {
      localStorage.setItem('workflows_requests', JSON.stringify(mockRequests));
    }
    if (!localStorage.getItem('workflows_broadcasts')) {
      localStorage.setItem('workflows_broadcasts', JSON.stringify(mockBroadcasts));
    }
  };

  const getLocalData = (key) => {
    return JSON.parse(localStorage.getItem(key) || '[]');
  };

  const setLocalData = (key, val) => {
    localStorage.setItem(key, JSON.stringify(val));
  };

  const logActivity = (detail) => {
    const act = getLocalData('workflows_activities');
    act.unshift({
      id: Date.now(),
      detail,
      created_at: new Date().toISOString()
    });
    setLocalData('workflows_activities', act.slice(0, 50));
    setActivityLogs(act);
  };

  // API Call Orchestration
  const fetchAllData = async () => {
    setLoading(true);
    loadStateFromLocalStorage();

    const token = localStorage.getItem('auth_token');
    const headers = { 'Authorization': `Bearer ${token}` };

    try {
      // 1. Fetch Workflows
      try {
        const res = await axios.get(`/api/workflows/?user_id=${userId}`, { headers });
        if (res.data && Array.isArray(res.data)) {
          setWorkflows(res.data);
          setLocalData('workflows_list', res.data);
        } else {
          setWorkflows(getLocalData('workflows_list'));
        }
      } catch (err) {
        console.warn('API error workflows, loading local storage.', err);
        setWorkflows(getLocalData('workflows_list'));
      }

      // 2. Fetch Groups
      try {
        const res = await axios.get(`/api/stages/approver-groups?user_id=${userId}`, { headers });
        if (res.data && Array.isArray(res.data)) {
          setGroups(res.data);
          setLocalData('workflows_groups', res.data);
        } else {
          setGroups(getLocalData('workflows_groups'));
        }
      } catch (err) {
        console.warn('API error groups, loading local storage.', err);
        setGroups(getLocalData('workflows_groups'));
      }

      // 3. Fetch Users
      if (!isEmployee) {
        try {
          const res = await axios.get(`/api/stages/users?user_id=${userId}`, { headers });
          if (res.data && Array.isArray(res.data)) {
            const mappedUsers = res.data.map(u => ({
              id: u.id,
              name: u.name || `${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Unknown',
              firstName: u.firstName,
              lastName: u.lastName,
              email: u.email
            }));
            setUsers(mappedUsers);
            setLocalData('workflows_users', mappedUsers);
          } else {
            setUsers(getLocalData('workflows_users'));
          }
        } catch (err) {
          console.warn('API error users, loading local storage.', err);
          setUsers(getLocalData('workflows_users'));
        }
      }

      // 4. Fetch Requests
      try {
        const res = await axios.get(`/api/requests/?user_id=${userId}`, { headers });
        if (res.data && Array.isArray(res.data)) {
          const sorted = [...res.data].sort((a, b) => new Date(b.submitted_at) - new Date(a.submitted_at));
          setRequests(sorted);
          setLocalData('workflows_requests', sorted);
        } else {
          setRequests(getLocalData('workflows_requests'));
        }
      } catch (err) {
        console.warn('API error requests, loading local storage.', err);
        setRequests(getLocalData('workflows_requests'));
      }

      // 5. Fetch Broadcast messages & OOO status
      if (!isEmployee) {
        try {
          const res = await axios.get(`/api/messages/?user_id=${userId}`, { headers });
          if (res.data && Array.isArray(res.data)) {
            setActiveBroadcasts(res.data);
            setLocalData('workflows_broadcasts', res.data);
          } else {
            setActiveBroadcasts(getLocalData('workflows_broadcasts'));
          }
        } catch (err) {
          setActiveBroadcasts(getLocalData('workflows_broadcasts'));
        }
      }

      // Fetch OOO config
      try {
        const res = await axios.get(`/api/auth/me?user_id=${userId}`, { headers });
        if (res.data) {
          setOooUntil(res.data.ooo_until ? res.data.ooo_until.slice(0, 16) : '');
          setDelegateId(res.data.delegate_id || '');
        }
      } catch (err) {
        console.warn('OOO fetch error, keeping default.');
      }

      // Load activities
      setActivityLogs(getLocalData('workflows_activities'));

    } catch (e) {
      console.error('Workflow page reload error', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, [currentTab]);

  // Become-a-Supplier requests carry a registrationId in request_metadata — fetch the full
  // application (documents + extracted/verified fields) so the approver can actually see
  // what they're approving instead of just the generic request title/status.
  useEffect(() => {
    setReviewDetails(null);
    setReviewError('');
    setExpandedDocType(null);
    setVendorDocTypeChoice({});
    setVendorCategoryError('');
    setActionError('');
    setTdsExemptDecision(undefined);
    const registrationId = selectedRequest?.request_metadata?.registrationId;
    if (!selectedRequest || selectedRequest.request_type !== 'vendor_registration' || !registrationId) return;

    setReviewLoading(true);
    const token = localStorage.getItem('auth_token');
    const authHeader = { headers: { Authorization: `Bearer ${token}` } };
    axios.get(`/api/supplier-registration/${registrationId}`, authHeader)
      .then(({ data }) => setReviewDetails(data.data?.result || null))
      .catch(() => setReviewError('Could not load the application details.'))
      .finally(() => setReviewLoading(false));

    if (Object.keys(vendorDocTypeMenu).length === 0) {
      const qs = VENDOR_COMPANY_CODES.map((c) => `companyCode=${c}`).join('&');
      axios.get(`/api/supplier-registration/document-types?${qs}`, authHeader)
        .then(({ data }) => {
          const menu = {};
          for (const cc of VENDOR_COMPANY_CODES) menu[cc] = [];
          for (const dt of (data || [])) {
            for (const a of (dt.assignments || [])) {
              if (menu[a.companyCode]) menu[a.companyCode].push({ code: dt.code, description: dt.description, classification: dt.classification });
            }
          }
          setVendorDocTypeMenu(menu);
        })
        .catch(() => {});
    }

    if (Object.keys(companyNames).length === 0) {
      axios.get('/api/mm/companies', authHeader)
        .then(({ data }) => {
          const names = {};
          for (const c of (data?.companies || [])) names[c.companyCode] = c.companyName;
          setCompanyNames(names);
        })
        .catch(() => {});
    }
  }, [selectedRequest]);

  // A vendor's self-service "change my document/answer" request — same webhook/approval
  // mechanics as vendor_registration above, carrying changeRequestId instead of registrationId.
  const [changeRequestDetail, setChangeRequestDetail] = useState(null);
  useEffect(() => {
    setChangeRequestDetail(null);
    const changeRequestId = selectedRequest?.request_metadata?.changeRequestId;
    if (!selectedRequest || selectedRequest.request_type !== 'vendor_change_request' || !changeRequestId) return;

    setReviewLoading(true);
    const token = localStorage.getItem('auth_token');
    axios.get(`/api/supplier-registration/change-request/${changeRequestId}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(({ data }) => setChangeRequestDetail(data.data?.result || null))
      .catch(() => setReviewError('Could not load the change request details.'))
      .finally(() => setReviewLoading(false));
  }, [selectedRequest]);

  // A vendor's service entry sheet, routed through the PR Approval workflow (see
  // ServiceEntrySheetService.submitForApproval) — sheetId comes back in request_metadata the same
  // way registrationId/changeRequestId do for the two request types above. The shared
  // GET /api/service-entry/sheets/{id} endpoint already serves both vendor and staff callers.
  const [serviceEntrySheetDetail, setServiceEntrySheetDetail] = useState(null);
  useEffect(() => {
    setServiceEntrySheetDetail(null);
    const sheetId = selectedRequest?.request_metadata?.sheetId;
    if (!selectedRequest || selectedRequest.request_type !== 'service_entry_sheet' || !sheetId) return;

    setReviewLoading(true);
    const token = localStorage.getItem('auth_token');
    axios.get(`/api/service-entry/sheets/${sheetId}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(({ data }) => setServiceEntrySheetDetail(data || null))
      .catch(() => setReviewError('Could not load the service entry sheet.'))
      .finally(() => setReviewLoading(false));
  }, [selectedRequest]);

  const [expandedDocType, setExpandedDocType] = useState(null);
  const [viewerDoc, setViewerDoc] = useState(null);

  // Opens the document in SecureDocumentViewer (canvas-rendered, view-only — see that
  // component) rather than the plain new-tab blob this used to do, so a reviewer can look at a
  // supplier's document without it being trivially "Save As"-able. The backend still streams
  // it with an inline disposition through /preview (not FolderIt's own presigned, download-
  // forcing link) — the viewer component does its own authenticated blob fetch from doc.previewUrl.
  const handleViewDocument = (doc) => {
    if (!doc.previewUrl) return;
    setViewerDoc(doc);
  };

  // WORKFLOW CRUD HANDLERS
  const handleWfSubmit = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('auth_token');
    const headers = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' };

    let autoApproveConditions = null;
    if (wfConditions.trim()) {
      try {
        autoApproveConditions = JSON.parse(wfConditions);
      } catch (err) {
        alert('Invalid JSON in Auto-approve Conditions');
        return;
      }
    }

    const payload = {
      name: wfName,
      description: wfDesc,
      type: wfType,
      notification_channel: wfNotif,
      rejection_behavior: wfRejectBehavior,
      escalation_hours: Number(wfEscalateHours),
      amount_threshold: wfThreshold ? parseFloat(wfThreshold) : null,
      auto_approve_conditions: autoApproveConditions,
      stages: wfStages.map((s, idx) => ({ ...s, order: idx }))
    };

    try {
      if (editingWfId) {
        await axios.put(`/api/workflows/${editingWfId}?user_id=${userId}`, payload, { headers });
        logActivity(`Updated Workflow template "${wfName}"`);
      } else {
        await axios.post(`/api/workflows/?user_id=${userId}`, payload, { headers });
        logActivity(`Created new Workflow template "${wfName}"`);
      }
      setShowWfModal(false);
      fetchAllData();
    } catch (err) {
      console.warn('API save failed. Saving locally.');
      // Local fallback
      const localWfs = getLocalData('workflows_list');
      if (editingWfId) {
        const index = localWfs.findIndex(w => w.id === editingWfId);
        if (index !== -1) {
          localWfs[index] = { ...localWfs[index], ...payload, updated_at: new Date().toISOString() };
        }
        logActivity(`Updated Workflow template "${wfName}" locally`);
      } else {
        const newWf = { id: Date.now(), ...payload, is_active: true, updated_at: new Date().toISOString() };
        localWfs.push(newWf);
        logActivity(`Created Workflow template "${wfName}" locally`);
      }
      setLocalData('workflows_list', localWfs);
      setShowWfModal(false);
      fetchAllData();
    }
  };

  const handleWfDelete = async (id, name) => {
    if (!confirm(`Are you sure you want to delete the workflow "${name}"?`)) return;
    const token = localStorage.getItem('auth_token');
    const headers = { 'Authorization': `Bearer ${token}` };

    try {
      await axios.delete(`/api/workflows/${id}?user_id=${userId}`, { headers });
      logActivity(`Deleted Workflow template "${name}"`);
      fetchAllData();
    } catch (err) {
      console.warn('API delete failed. Deleting locally.');
      const localWfs = getLocalData('workflows_list').filter(w => w.id !== id);
      setLocalData('workflows_list', localWfs);
      logActivity(`Deleted Workflow template "${name}" locally`);
      fetchAllData();
    }
  };

  const openWfCreate = () => {
    setEditingWfId(null);
    setWfName('');
    setWfDesc('');
    setWfType('approval');
    setWfNotif('email');
    setWfRejectBehavior('stop');
    setWfEscalateHours(24);
    setWfThreshold('');
    setWfConditions('');
    setWfStages([
      { name: 'Compliance Verification', type: 'approval', approver_group_id: groups[0]?.id || '', voting_rule: 'any', sla_hours: 48, is_optional: false, instructions: '' }
    ]);
    setShowWfModal(true);
  };

  const openWfEdit = (wf) => {
    setEditingWfId(wf.id);
    setWfName(wf.name);
    setWfDesc(wf.description || '');
    setWfType(wf.type || 'approval');
    setWfNotif(wf.notification_channel || 'email');
    setWfRejectBehavior(wf.rejection_behavior || 'stop');
    setWfEscalateHours(wf.escalation_hours || 24);
    setWfThreshold(wf.amount_threshold || '');
    setWfConditions(wf.auto_approve_conditions ? JSON.stringify(wf.auto_approve_conditions, null, 2) : '');
    setWfStages(wf.stages || []);
    setShowWfModal(true);
  };

  // STAGE HANDLERS
  const addStageRow = () => {
    setWfStages([...wfStages, {
      name: `Stage ${wfStages.length + 1}`,
      type: 'approval',
      approver_group_id: groups[0]?.id || '',
      voting_rule: 'any',
      sla_hours: 24,
      is_optional: false,
      instructions: ''
    }]);
  };

  const removeStageRow = (index) => {
    if (wfStages.length <= 1) {
      alert('A workflow must have at least one stage.');
      return;
    }
    setWfStages(wfStages.filter((_, idx) => idx !== index));
  };

  const updateStageField = (index, field, value) => {
    const updated = [...wfStages];
    updated[index][field] = value;
    setWfStages(updated);
  };

  // REQUEST MANAGEMENT HANDLERS
  const handleReqSubmit = async (e) => {
    e.preventDefault();
    const selectedWf = workflows.find(w => w.id === Number(reqWfId));
    if (!selectedWf) return;

    const token = localStorage.getItem('auth_token');
    const headers = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' };

    let context = {};
    if (reqContext.trim()) {
      try { context = JSON.parse(reqContext); } catch (err) { alert('Invalid context JSON'); return; }
    }

    const payload = {
      title: reqTitle,
      workflow_id: selectedWf.id,
      entity_details: reqEntity,
      amount: reqAmount ? parseFloat(reqAmount) : null,
      context
    };

    try {
      await axios.post(`/api/requests/?user_id=${userId}`, payload, { headers });
      logActivity(`Submitted new approval request for "${reqTitle}"`);
      setShowReqModal(false);
      fetchAllData();
    } catch (err) {
      console.warn('API request creation failed, using local fallback.');
      const localReqs = getLocalData('workflows_requests');
      const newReq = {
        id: Date.now(),
        title: reqTitle,
        workflow_name: selectedWf.name,
        workflow_id: selectedWf.id,
        entity_details: reqEntity,
        current_stage: 0,
        status: 'pending',
        pending_group_name: groups.find(g => g.id === selectedWf.stages[0]?.approver_group_id)?.name || 'First Approvers',
        submitted_at: new Date().toISOString(),
        history: [{ user_name: currentUser.firstName, action: 'initiated', comment: 'Request created locally.', created_at: new Date().toISOString() }],
        stages: selectedWf.stages || []
      };
      localReqs.unshift(newReq);
      setLocalData('workflows_requests', localReqs);
      logActivity(`Created Request "${reqTitle}" locally`);
      setShowReqModal(false);
      fetchAllData();
    }
  };

  const processRequestAction = async (action) => {
    const token = localStorage.getItem('auth_token');
    const headers = { 'Authorization': `Bearer ${token}` };
    // WorkFlow's real action endpoint is POST /api/requests/action/{id} with action/user_id/
    // comment as query params (not a JSON body) — action here is "approve"/"reject" from the
    // buttons below, but the API expects "approved"/"rejected".
    const wfAction = action === 'approve' ? 'approved' : 'rejected';
    setActionError('');

    try {
      const mappedAction = action === 'approve' ? 'approved' : 'rejected';
      const response = await axios.post(`/api/requests/action/${selectedRequest.id}`, null, {
        params: { action: mappedAction, user_id: userId, comment: actionComment },
        headers,
      });

      logActivity(`Processed action "${action}" on Request #${selectedRequest.id}`);

      if (response.data && response.data.status === 'approved') {
        const prId = response.data.request_metadata?.prId || selectedRequest.request_metadata?.prId;
        if (prId) {
          try {
            await axios.post(`/api/purchase-requisitions/${prId}/status`, { status: 'APPROVED' }, { headers });
            console.log(`Updated PR ${prId} status to APPROVED`);
          } catch (e) { console.error('Failed to update PR status', e); }
        }
      } else if (response.data && response.data.status === 'rejected') {
        const prId = response.data.request_metadata?.prId || selectedRequest.request_metadata?.prId;
        if (prId) {
          try {
            await axios.post(`/api/purchase-requisitions/${prId}/status`, { status: 'REJECTED' }, { headers });
            console.log(`Updated PR ${prId} status to REJECTED`);
          } catch (e) { console.error('Failed to update PR status', e); }
        }
      }

      setSelectedRequest(null);
      setActionComment('');
      fetchAllData();
    } catch (err) {
      // A real response (e.g. the backend's 400 "You have already acted on this stage") means
      // the server understood and refused the action — showing that to the user beats silently
      // faking a local "success" via the offline fallback below, which used to make a rejected
      // second vote look like it worked while actually changing nothing.
      if (err.response) {
        setActionError(err.response.data?.detail || err.response.data?.statusMsg || 'Could not process this action. It may already have been recorded.');
        return;
      }
      console.warn('API Action processing failed. Acting locally.');
      const localReqs = getLocalData('workflows_requests');
      const idx = localReqs.findIndex(r => r.id === selectedRequest.id);
      if (idx !== -1) {
        const req = localReqs[idx];
        req.history.push({
          user_name: `${currentUser.firstName} ${currentUser.lastName}`,
          action: action === 'approve' ? 'approved' : 'rejected',
          comment: actionComment || 'No comment provided.',
          created_at: new Date().toISOString()
        });

        if (action === 'approve') {
          if (req.current_stage + 1 >= (req.stages?.length || 1)) {
            req.status = 'approved';
            req.pending_group_name = 'Completed';
          } else {
            req.current_stage += 1;
            const nextGroupId = req.stages[req.current_stage]?.approver_group_id;
            req.pending_group_name = groups.find(g => g.id === nextGroupId)?.name || 'Next Group';
          }
        } else {
          req.status = 'rejected';
          req.pending_group_name = 'Rejected';
        }

        localReqs[idx] = req;
        setLocalData('workflows_requests', localReqs);
        logActivity(`Processed action "${action}" on Request #${selectedRequest.id} locally`);
      }
      setSelectedRequest(null);
      setActionComment('');
      fetchAllData();
    }
  };

  // Three cases, depending on which stage of vendor_registration is currently pending (see
  // pendingGroupName above):
  //  - Approval Manager: picks only which company team(s) to route to (setCompanyRouting) — no
  //    document types at this stage at all.
  //  - A company team (Aerospace/Fasteners): picks Product/Service/etc. for ONLY its own company
  //    (setVendorDocumentTypes, scoped to teamCompanyCode) — skipped if that company already has
  //    a decision (e.g. a retry, or this team's own earlier partial action).
  //  - Fallback (anything else, e.g. an in-flight request still running under the old single-
  //    stage config): the original "decide for every company in one shot" behavior.
  const handleApproveClick = async () => {
    if (selectedRequest?.request_type !== 'vendor_registration' || !reviewDetails) {
      processRequestAction('approve');
      return;
    }

    if (isApprovalManagerStage) {
      if (routingCompanyCodes.length === 0) {
        setVendorCategoryError('Pick at least one company before approving.');
        return;
      }
      setDecidingCategory(true);
      setVendorCategoryError('');
      try {
        const token = localStorage.getItem('auth_token');
        await axios.post(
          `/api/supplier-registration/${selectedRequest.request_metadata.registrationId}/company-routing`,
          { companyCodes: routingCompanyCodes },
          { headers: { Authorization: `Bearer ${token}` } }
        );
        processRequestAction('approve');
      } catch (err) {
        setVendorCategoryError(err.response?.data?.statusMsg || 'Could not record the company routing. Try again.');
      } finally {
        setDecidingCategory(false);
      }
      return;
    }

    const existing = reviewDetails.documentTypeSelections || [];
    const companiesToDecide = teamCompanyCode
      ? (existing.some((s) => s.companyCode === teamCompanyCode) ? [] : [teamCompanyCode])
      : VENDOR_COMPANY_CODES.filter((cc) => !existing.some((s) => s.companyCode === cc));

    if (companiesToDecide.length === 0) {
      processRequestAction('approve');
      return;
    }

    const selections = companiesToDecide.flatMap((cc) =>
      (vendorDocTypeChoice[cc] || []).map((code) => ({ companyCode: cc, docTypeCode: code }))
    );
    if (selections.length === 0) {
      setVendorCategoryError('Pick at least one document type before approving.');
      return;
    }
    if (companiesToDecide.some(companyHasServiceSelected) && tdsExemptClaimed && tdsExemptDecision === undefined) {
      setVendorCategoryError('Accept or reject the vendor\'s TDS exemption before approving.');
      return;
    }
    const tdsExemptApproved = tdsExemptClaimed && tdsExemptDecision === 'approved';
    setDecidingCategory(true);
    setVendorCategoryError('');
    try {
      const token = localStorage.getItem('auth_token');
      await axios.post(
        `/api/supplier-registration/${selectedRequest.request_metadata.registrationId}/document-types`,
        { selections, withholdingTaxKeys, tdsExemptApproved },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      processRequestAction('approve');
    } catch (err) {
      setVendorCategoryError(err.response?.data?.statusMsg || 'Could not record the document types. Try again.');
    } finally {
      setDecidingCategory(false);
    }
  };

  // The stage currently blocking the request, its recorded votes (actions), and the full
  // required-approver roster for it (from workflow_snapshot — see workflow_snapshot.py on the
  // WorkFlow service: this stays "frozen" as of submission even if the workflow is edited
  // later). Used both to render an approval trail everyone in the group can see, and to stop
  // showing an active Approve/Reject control to someone who already voted on this stage —
  // the backend already rejects a second vote with 400, this just keeps the UI honest about it.
  const activeStage = selectedRequest?.stages?.find(s => s.stage_order === selectedRequest.current_stage);
  const activeStageMembers = selectedRequest?.workflow_snapshot?.stages
    ?.find(s => s.order === selectedRequest.current_stage)?.members || [];
  const activeStageActions = activeStage?.actions || [];
  const myStageAction = activeStageActions.find(a => a.approver_id === userId);
  const outstandingApprovers = activeStageMembers.filter(
    m => !activeStageActions.some(a => a.approver_id === m.user_id)
  );

  // GROUP CRUD HANDLERS
  const handleGroupCreate = async (e) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    const token = localStorage.getItem('auth_token');
    const headers = { 'Authorization': `Bearer ${token}` };

    try {
      await axios.post(`/api/stages/approver-groups?name=${encodeURIComponent(newGroupName)}&user_id=${userId}`, {}, { headers });
      logActivity(`Created Approver Group "${newGroupName}"`);
      setNewGroupName('');
      setShowGroupModal(false);
      fetchAllData();
    } catch (err) {
      console.warn('API group creation failed. Creating locally.');
      const localGrps = getLocalData('workflows_groups');
      const newGrp = { id: Date.now(), name: newGroupName, role: 'Custom Role', members: [] };
      localGrps.push(newGrp);
      setLocalData('workflows_groups', localGrps);
      logActivity(`Created Approver Group "${newGroupName}" locally`);
      setNewGroupName('');
      setShowGroupModal(false);
      fetchAllData();
    }
  };

  const handleGroupDelete = async (id, name) => {
    if (!confirm(`Are you sure you want to delete Approver Group "${name}"?`)) return;
    const token = localStorage.getItem('auth_token');
    const headers = { 'Authorization': `Bearer ${token}` };

    try {
      await axios.delete(`/api/stages/approver-groups/${id}?user_id=${userId}`, { headers });
      logActivity(`Deleted Approver Group "${name}"`);
      fetchAllData();
    } catch (err) {
      console.warn('API delete group failed. Deleting locally.');
      const localGrps = getLocalData('workflows_groups').filter(g => g.id !== id);
      setLocalData('workflows_groups', localGrps);
      logActivity(`Deleted Approver Group "${name}" locally`);
      fetchAllData();
    }
  };

  const addGroupMember = async (groupId, targetUserId) => {
    const token = localStorage.getItem('auth_token');
    const headers = { 'Authorization': `Bearer ${token}` };

    try {
      await axios.post(`/api/stages/approver-groups/${groupId}/members?user_id=${userId}`, { user_id: targetUserId, sequential_order: 1, is_optional: false }, { headers });
      logActivity(`Added user ${targetUserId} to Approver Group ${groupId}`);
      fetchAllData();
    } catch (err) {
      console.warn('API add group member failed. Adding locally.');
      const localGrps = getLocalData('workflows_groups');
      const index = localGrps.findIndex(g => g.id === groupId);
      if (index !== -1) {
        const u = users.find(x => x.id === targetUserId);
        if (u) {
          if (!localGrps[index].members) localGrps[index].members = [];
          localGrps[index].members.push({ id: u.id, name: `${u.firstName || ''} ${u.lastName || ''}`, email: u.email, sequential_order: 1 });
        }
      }
      setLocalData('workflows_groups', localGrps);
      logActivity(`Added member locally.`);
      fetchAllData();
    }
  };

  const removeGroupMember = async (groupId, targetUserId) => {
    if (!confirm('Remove member from group?')) return;
    const token = localStorage.getItem('auth_token');
    const headers = { 'Authorization': `Bearer ${token}` };

    try {
      await axios.delete(`/api/stages/approver-groups/${groupId}/members/${targetUserId}?user_id=${userId}`, { headers });
      logActivity(`Removed user ${targetUserId} from Approver Group ${groupId}`);
      fetchAllData();
    } catch (err) {
      console.warn('API remove group member failed. Removing locally.');
      const localGrps = getLocalData('workflows_groups');
      const index = localGrps.findIndex(g => g.id === groupId);
      if (index !== -1 && localGrps[index].members) {
        localGrps[index].members = localGrps[index].members.filter(m => m.id !== targetUserId);
      }
      setLocalData('workflows_groups', localGrps);
      logActivity(`Removed member locally.`);
      fetchAllData();
    }
  };

  // SETTINGS / OOO HANDLERS
  const handleSaveOoo = async (e) => {
    e.preventDefault();
    setSavingOoo(true);

    const token = localStorage.getItem('auth_token');
    const headers = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' };

    const payload = {
      ooo_until: oooUntil ? new Date(oooUntil).toISOString() : null,
      delegate_id: delegateId ? parseInt(delegateId) : null
    };

    try {
      await axios.patch(`/api/auth/me/out-of-office?user_id=${userId}`, payload, { headers });
      alert('Out-of-office delegation settings saved successfully!');
      logActivity('Updated OOO and delegation settings.');
    } catch (err) {
      console.warn('OOO API update failed, saving locally.');
      alert('OOO settings saved locally.');
      logActivity('Updated OOO and delegation settings locally.');
    } finally {
      setSavingOoo(false);
    }
  };

  const handleSendStandalone = async (e) => {
    e.preventDefault();
    if (!saToEmails) {
      alert('Please specify recipients.');
      return;
    }

    const token = localStorage.getItem('auth_token');
    const headers = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' };

    let context = null;
    if (saContext.trim()) {
      try { context = JSON.parse(saContext); } catch (err) { alert('Invalid context JSON'); return; }
    }

    const payload = {
      to_emails: saToEmails.split(',').map(em => em.trim()).filter(em => em),
      subject: saSubject,
      message: saMessage,
      context,
      reminder_interval_hours: saInterval ? parseInt(saInterval) : null,
      max_reminders: saMaxReminders ? parseInt(saMaxReminders) : null
    };

    try {
      await axios.post(`/api/messages/?user_id=${userId}`, payload, { headers });
      alert('Standalone notification triggered successfully!');
      logActivity(`Fired standalone notification: "${saSubject}"`);
      setSaToEmails('');
      setSaSubject('');
      setSaMessage('');
      setSaContext('');
      setSaInterval('');
      setSaMaxReminders('');
      fetchAllData();
    } catch (err) {
      console.warn('API send message failed. Simulating locally.');
      const localBroadcasts = getLocalData('workflows_broadcasts');
      localBroadcasts.push({
        id: Date.now(),
        subject: saSubject || 'One-off Notification',
        to_emails: payload.to_emails,
        reminder_interval_hours: payload.reminder_interval_hours,
        reminders_sent: 1,
        max_reminders: payload.max_reminders
      });
      setLocalData('workflows_broadcasts', localBroadcasts);
      alert('Message processed locally.');
      logActivity(`Fired standalone notification locally: "${saSubject}"`);
      setSaToEmails('');
      setSaSubject('');
      setSaMessage('');
      setSaContext('');
      setSaInterval('');
      setSaMaxReminders('');
      fetchAllData();
    }
  };

  const handleDeactivateMessage = async (id) => {
    if (!confirm('Deactivate this broadcast sequence?')) return;
    const token = localStorage.getItem('auth_token');
    const headers = { 'Authorization': `Bearer ${token}` };

    try {
      await axios.patch(`/api/messages/${id}/deactivate?user_id=${userId}`, {}, { headers });
      logActivity(`Stopped broadcast message #${id}`);
      fetchAllData();
    } catch (err) {
      const localBroadcasts = getLocalData('workflows_broadcasts').filter(b => b.id !== id);
      setLocalData('workflows_broadcasts', localBroadcasts);
      logActivity(`Stopped broadcast message #${id} locally`);
      fetchAllData();
    }
  };

  // EMAIL ACTION TRIGGER
  const handleProcessEmailToken = async (e) => {
    e.preventDefault();
    if (!emailToken.trim()) return;

    setEmailProcessingState('loading');
    setEmailActionError('');

    try {
      const res = await axios.get(`/api/requests/action/${emailToken}`);
      setEmailProcessingState('success');
      setEmailActionResult(res.data);
      logActivity(`Email token processed successfully: "${emailToken}"`);
      fetchAllData();
    } catch (err) {
      console.warn('API Action via token failed, trying local mock fallback.');
      const parts = emailToken.split('_');
      if (parts.length >= 2) {
        const action = parts[0]; // "approve" or "reject"
        const reqId = parseInt(parts[1]);

        const localReqs = getLocalData('workflows_requests');
        const idx = localReqs.findIndex(r => r.id === reqId);

        if (idx !== -1) {
          const req = localReqs[idx];
          req.history.push({
            user_name: 'Email Approver Link',
            action: action === 'approve' ? 'approved' : 'rejected',
            comment: 'Processed via single-click token-based email link.',
            created_at: new Date().toISOString()
          });

          if (action === 'approve') {
            if (req.current_stage + 1 >= (req.stages?.length || 1)) {
              req.status = 'approved';
              req.pending_group_name = 'Completed';
            } else {
              req.current_stage += 1;
              const nextGroupId = req.stages[req.current_stage]?.approver_group_id;
              req.pending_group_name = groups.find(g => g.id === nextGroupId)?.name || 'Next Group';
            }
          } else {
            req.status = 'rejected';
            req.pending_group_name = 'Rejected';
          }

          localReqs[idx] = req;
          setLocalData('workflows_requests', localReqs);
          setEmailProcessingState('success');
          setEmailActionResult(req);
          logActivity(`Simulated token action: request #${reqId} (${action})`);
          fetchAllData();
          return;
        }
      }
      setEmailProcessingState('error');
      setEmailActionError(err.response?.data?.detail || 'Token has expired or is invalid.');
    }
  };

  // Helper date formatter
  const formatTimeAgo = (dateStr) => {
    if (!dateStr) return '—';
    const normStr = (String(dateStr).endsWith('Z') || String(dateStr).includes('+')) ? dateStr : dateStr + 'Z';
    const parsedDate = new Date(normStr);
    const validDate = isNaN(parsedDate.getTime()) ? new Date(dateStr) : parsedDate;
    const diffMs = new Date() - validDate;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHrs = Math.floor(diffMins / 60);
    if (diffMins < 1 || diffMs < 0) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHrs < 24) return `${diffHrs}h ago`;
    return validDate.toLocaleDateString();
  };

  // Analytics Computation
  const computeAnalytics = () => {
    const total = requests.length;
    const approved = requests.filter(r => r.status === 'approved').length;
    const rejected = requests.filter(r => r.status === 'rejected').length;
    const pending = requests.filter(r => r.status === 'pending').length;
    const rate = total > 0 ? Math.round((approved / (approved + rejected || 1)) * 100) : 0;

    return { total, approved, rejected, pending, rate };
  };

  const stats = computeAnalytics();

  return (
    <div className="screen fade-in-slide">
      <PageHeader
        onBack={isEmployee ? () => (onNavigate ? onNavigate('dashboard') : window.history.back()) : onBack}
        title="Workflow Automation Center"
        actions={(
          <>
            {currentTab === 'wf_list' && (
              <Button onClick={openWfCreate} className="btn-success btn-sm">
                <i className="fas fa-plus me-1"></i> Create Workflow
              </Button>
            )}
            {currentTab === 'wf_requests' && (
              <Button onClick={() => setShowReqModal(true)} className="btn-success btn-sm">
                <i className="fas fa-plus me-1"></i> New Request
              </Button>
            )}
            {currentTab === 'wf_groups' && (
              <Button onClick={() => setShowGroupModal(true)} className="btn-success btn-sm">
                <i className="fas fa-plus me-1"></i> Create Group
              </Button>
            )}
          </>
        )}
      />

      {/* Tabs list inside screen (dual routing support) */}
      {!isEmployee && (
        <div className="card border-0 shadow-sm mb-4">
          <div className="card-body p-2">
            <ul className="nav nav-pills gap-1">
              {[
                { id: 'wf_dashboard', label: 'Dashboard', icon: 'fas fa-tachometer-alt' },
                { id: 'wf_list', label: 'Workflows', icon: 'fas fa-project-diagram' },
                { id: 'wf_requests', label: 'Requests', icon: 'fas fa-tasks' },
                { id: 'wf_groups', label: 'Groups', icon: 'fas fa-users' },
                { id: 'wf_analytics', label: 'Analytics', icon: 'fas fa-chart-pie' },
                { id: 'wf_email_action', label: 'Email Action', icon: 'fas fa-envelope-open-text' },
                { id: 'wf_settings', label: 'Settings', icon: 'fas fa-cog' }
              ].map(tab => (
                <li key={tab.id} className="nav-item">
                  <button
                    className={`nav-link border-0 py-2 px-3 rounded fw-semibold small d-flex align-items-center gap-2 ${currentTab === tab.id ? 'active-tab-style' : 'text-dark hover-tab-style'
                      }`}
                    onClick={() => onNavigate ? onNavigate(tab.id) : null}
                  >
                    <i className={tab.icon} style={{ fontSize: '12px' }}></i>
                    {tab.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-success" role="status"></div>
          <p className="text-muted mt-2 small">Loading workflow engine data...</p>
        </div>
      ) : (
        <>
          {/* DASHBOARD TAB */}
          {currentTab === 'wf_dashboard' && (
            <div className="row g-4">
              {/* Quick Stats */}
              <div className="col-12">
                <div className="row g-3">
                  <div className="col-md-3 col-sm-6">
                    <div className="card border-0 shadow-sm p-4 bg-white">
                      <div className="text-muted small fw-bold text-uppercase">Total Requests</div>
                      <div className="fs-2 fw-bold text-dark mt-2">{stats.total}</div>
                      <small className="text-muted">Workflow executions</small>
                    </div>
                  </div>
                  <div className="col-md-3 col-sm-6">
                    <div className="card border-0 shadow-sm p-4 bg-white">
                      <div className="text-muted small fw-bold text-uppercase">Pending Approval</div>
                      <div className="fs-2 fw-bold text-warning mt-2">{stats.pending}</div>
                      <small className="text-warning fw-bold">Awaiting action</small>
                    </div>
                  </div>
                  <div className="col-md-3 col-sm-6">
                    <div className="card border-0 shadow-sm p-4 bg-white">
                      <div className="text-muted small fw-bold text-uppercase">Approval Rate</div>
                      <div className="fs-2 fw-bold text-success mt-2">{stats.rate}%</div>
                      <small className="text-success fw-bold">Conversion efficacy</small>
                    </div>
                  </div>
                  <div className="col-md-3 col-sm-6">
                    <div className="card border-0 shadow-sm p-4 bg-white">
                      <div className="text-muted small fw-bold text-uppercase">Rejections</div>
                      <div className="fs-2 fw-bold text-danger mt-2">{stats.rejected}</div>
                      <small className="text-muted">Unapproved requests</small>
                    </div>
                  </div>
                </div>
              </div>

              {/* Awaiting My Action requests */}
              <div className="col-lg-8 col-12">
                <div className="card border-0 shadow-sm">
                  <div className="card-header bg-white border-0 py-3 d-flex justify-content-between align-items-center">
                    <h6 className="fw-bold text-dark mb-0">Active Requests Queue</h6>
                    <select 
                      className="form-select form-select-sm w-auto"
                      value={requestFilter}
                      onChange={(e) => setRequestFilter(e.target.value)}
                    >
                      <option value="pending">Pending</option>
                      <option value="approved">Approved</option>
                      <option value="rejected">Rejected</option>
                      <option value="cancelled">Cancelled</option>
                      <option value="all">All Statuses</option>
                    </select>
                  </div>
                  <div className="card-body p-0">
                    <div className="table-responsive">
                      <table className="table table-hover align-middle mb-0">
                        <thead className="table-light text-muted fw-bold" style={{ fontSize: '11px' }}>
                          <tr>
                            <th className="ps-4 py-3">Request Name / ID</th>
                            <th>Workflow Flow</th>
                            <th>Current Task Group</th>
                            <th>Submitted Date</th>
                            <th>State</th>
                            <th className="text-end pe-4">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {requests.filter(req => requestFilter === 'all' ? true : req.status === requestFilter).length > 0 ? (
                            requests.filter(req => requestFilter === 'all' ? true : req.status === requestFilter).map(req => (
                              <tr key={req.id}>
                                <td className="ps-4">
                                  <div className="fw-bold text-dark small">{req.title || 'Untitled Request'}</div>
                                  <div className="text-muted" style={{ fontSize: '10px' }}>#{req.id}</div>
                                </td>
                                <td><span className="small fw-semibold text-muted">{req.workflow_name}</span></td>
                                <td><span className="badge bg-success-subtle text-success">{req.pending_group_name || 'Completed'}</span></td>
                                <td><span className="small text-muted">{formatTimeAgo(req.submitted_at)}</span></td>
                                <td>
                                  <span className={`badge ${req.status === 'approved' ? 'bg-success text-white' :
                                      req.status === 'rejected' ? 'bg-danger text-white' : 'bg-warning text-dark'
                                    } px-2.5 py-1 rounded-pill small`}>
                                    {req.status}
                                  </span>
                                </td>
                                <td className="text-end pe-4">
                                  <button onClick={() => setSelectedRequest(req)} className="btn btn-light btn-sm border px-2.5 py-1 text-success fw-bold" style={{ fontSize: '11.5px' }}>
                                    View Details
                                  </button>
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan="6" className="text-center py-5 text-muted small">No active requests matching filter.</td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>

              {/* Recent Activity Log */}
              <div className="col-lg-4 col-12">
                <div className="card border-0 shadow-sm" style={{ minHeight: '100%' }}>
                  <div className="card-header bg-white border-0 py-3">
                    <h6 className="fw-bold text-dark mb-0">Workflow Activity Logs</h6>
                  </div>
                  <div className="card-body py-2">
                    <div className="d-flex flex-column gap-3">
                      {activityLogs.length > 0 ? (
                        activityLogs.slice(0, 5).map(log => (
                          <div key={log.id} className="d-flex gap-2 align-items-start border-bottom pb-2">
                            <div className="bg-success-subtle text-success p-1 px-2 rounded-circle" style={{ fontSize: '10px' }}>
                              <i className="fas fa-check"></i>
                            </div>
                            <div className="text-start">
                              <p className="mb-0 text-dark small" style={{ fontSize: '12px' }}>{log.detail}</p>
                              <small className="text-muted" style={{ fontSize: '10px' }}>{formatTimeAgo(log.created_at)}</small>
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="text-center py-4 text-muted small">No activities logged yet.</div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* WORKFLOWS LIST TAB */}
          {currentTab === 'wf_list' && (
            <div className="card border-0 shadow-sm">
              <div className="card-body p-0">
                <div className="table-responsive">
                  <table className="table table-hover align-middle mb-0">
                    <thead className="table-light text-muted fw-bold" style={{ fontSize: '11px' }}>
                      <tr>
                        <th className="ps-4 py-3">Workflow Name</th>
                        <th>Stages / Steps</th>
                        <th>Rejection Behavior</th>
                        <th>Status</th>
                        <th>Last Modified</th>
                        <th className="text-end pe-4">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {workflows.length > 0 ? (
                        workflows.map(wf => (
                          <tr key={wf.id}>
                            <td className="ps-4">
                              <div className="fw-bold text-dark">{wf.name}</div>
                              <div className="text-muted small" style={{ maxWidth: '400px', fontSize: '11px' }}>{wf.description || 'No description provided.'}</div>
                            </td>
                            <td><span className="small fw-semibold">{wf.stages?.length || 0} Stages</span></td>
                            <td><span className="small text-muted font-monospace">{wf.rejection_behavior}</span></td>
                            <td>
                              <span className={`badge ${wf.is_active ? 'bg-success-subtle text-success' : 'bg-secondary-subtle text-secondary'} px-2.5 py-1 rounded`}>
                                {wf.is_active ? 'Active' : 'Draft'}
                              </span>
                            </td>
                            <td><span className="small text-muted">{formatTimeAgo(wf.updated_at || wf.created_at)}</span></td>
                            <td className="text-end pe-4">
                              <div className="d-flex justify-content-end gap-2">
                                <button onClick={() => openWfEdit(wf)} className="btn btn-light btn-sm border text-success fw-bold" style={{ fontSize: '11px' }}>Edit</button>
                                <button onClick={() => handleWfDelete(wf.id, wf.name)} className="btn btn-light btn-sm border text-danger fw-bold" style={{ fontSize: '11px' }}>Delete</button>
                              </div>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan="6" className="text-center py-5 text-muted small">No workflows created. Click "+ Create Workflow" to start.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* REQUESTS QUEUE TAB */}
          {currentTab === 'wf_requests' && (() => {
            // Pending-for-me is a proxy (status=pending, not my own submission) -- there's no
            // "it's at a stage I can act on" flag on a request today, just status and submitter.
            const pendingCountFor = (key) => requests.filter(r =>
              processKeyFor(r) === key && r.status === 'pending' && (key === 'gate_entry_approval' || r.submitter_id !== userId)).length;
            const processFiltered = processFilter === 'all'
              ? requests
              : requests.filter(req => processKeyFor(req) === processFilter);
            const visible = sortByDateDesc(processFiltered.filter(req =>
              (requestFilter === 'all' ? true : req.status === requestFilter) && dateFilter.isWithinRange(req.submitted_at)), 'submitted_at');
            return (
            <div>
              <div className="card border-0 shadow-sm mb-3">
                <div className="card-body p-2">
                  <ul className="nav nav-pills gap-1 flex-wrap">
                    <li className="nav-item">
                      <button
                        className={`nav-link ${processFilter === 'all' ? 'active' : ''}`}
                        onClick={() => setProcessFilter('all')}
                      >
                        All
                      </button>
                    </li>
                    {PROCESS_TABS.map(tab => {
                      const count = pendingCountFor(tab.key);
                      return (
                        <li className="nav-item" key={tab.key}>
                          <button
                            className={`nav-link d-flex align-items-center gap-2 ${processFilter === tab.key ? 'active' : ''}`}
                            onClick={() => setProcessFilter(tab.key)}
                          >
                            {tab.label}
                            {count > 0 && (
                              <span className={`badge rounded-pill ${processFilter === tab.key ? 'bg-light text-dark' : 'bg-warning text-dark'}`}>
                                {count}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>

              <div className="card border-0 shadow-sm">
                <div className="card-header bg-white border-0 py-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
                  <h6 className="fw-bold text-dark mb-0">Workflow Requests</h6>
                  <div className="d-flex gap-2">
                    <select
                      className="form-select form-select-sm w-auto"
                      value={requestFilter}
                      onChange={(e) => setRequestFilter(e.target.value)}
                    >
                      <option value="pending">Pending</option>
                      <option value="approved">Approved</option>
                      <option value="rejected">Rejected</option>
                      <option value="cancelled">Cancelled</option>
                      <option value="all">All Statuses</option>
                    </select>
                    <DateRangeFilterControl {...dateFilter} style={{ minWidth: 180 }} />
                  </div>
                </div>
                <div className="card-body p-0">
                  <div className="table-responsive">
                    <table className="table table-hover align-middle mb-0">
                      <thead className="table-light text-muted fw-bold" style={{ fontSize: '11px' }}>
                        <tr>
                          <th className="ps-4 py-3">Request Name / ID</th>
                          <th>Workflow Template</th>
                          <th>Target Context Details</th>
                          <th>Awaiting Approvers</th>
                          <th>Submitted At</th>
                          <th>Approval State</th>
                          <th className="text-end pe-4">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visible.length > 0 ? (
                          visible.map(req => (
                            <tr key={req.id}>
                              <td className="ps-4 font-monospace small">
                                <div className="fw-bold text-dark">#{req.id}</div>
                                <span className="text-muted" style={{ fontSize: '11px' }}>{req.title}</span>
                              </td>
                              <td><span className="small fw-semibold">{req.workflow_name}</span></td>
                              <td><span className="small text-muted">{entityDetailsFor(req)}</span></td>
                              <td><span className="badge bg-success-subtle text-success">{req.pending_group_name || 'Completed'}</span></td>
                              <td><span className="small text-muted">{formatTimeAgo(req.submitted_at)}</span></td>
                              <td>
                                <span className={`badge ${req.status === 'approved' ? 'bg-success text-white' :
                                    req.status === 'rejected' ? 'bg-danger text-white' : 'bg-warning text-dark'
                                  } px-2.5 py-1 rounded-pill small`}>
                                  {req.status}
                                </span>
                              </td>
                              <td className="text-end pe-4">
                                <button onClick={() => handleViewRequest(req)} className="btn btn-light btn-sm border px-3 py-1 text-success fw-bold" style={{ fontSize: '11px' }}>
                                  View
                                </button>
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan="7" className="text-center py-5 text-muted small">No request flow records matching filter.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
            );
          })()}

          {/* APPROVER GROUPS TAB */}
          {currentTab === 'wf_groups' && (
            <div className="row g-4">
              {groups.length > 0 ? (
                groups.map(group => (
                  <div key={group.id} className="col-md-6 col-12">
                    <div className="card border-0 shadow-sm p-4 h-100 bg-white">
                      <div className="d-flex justify-content-between align-items-start mb-3 border-bottom pb-2">
                        <div>
                          <h6 className="fw-bold text-dark mb-1">{group.name}</h6>
                          <span className="text-muted" style={{ fontSize: '11.5px' }}>Role/Responsibility: {group.role || 'General approver duties'}</span>
                        </div>
                        <button onClick={() => handleGroupDelete(group.id, group.name)} className="btn btn-light btn-sm border text-danger" style={{ fontSize: '10px' }}>
                          <i className="fas fa-trash-alt"></i>
                        </button>
                      </div>

                      {/* Active Members */}
                      <div className="mb-4">
                        <label className="text-muted small fw-bold text-uppercase d-block mb-2">Group Members</label>
                        <div className="d-flex flex-column gap-2" style={{ maxHeight: '200px', overflowY: 'auto' }}>
                          {group.members && group.members.length > 0 ? (
                            group.members.map(member => (
                              <div key={member.id} className="d-flex justify-content-between align-items-center bg-light p-2 rounded">
                                <div className="d-flex align-items-center gap-2">
                                  <div className="bg-success text-white rounded-circle d-flex align-items-center justify-content-center fw-bold" style={{ width: '24px', height: '24px', fontSize: '10px' }}>
                                    {member.name.charAt(0)}
                                  </div>
                                  <div className="text-start">
                                    <div className="small fw-bold text-dark">{member.name}</div>
                                    <div className="text-muted" style={{ fontSize: '10px' }}>{member.email}</div>
                                  </div>
                                </div>
                                <div className="d-flex align-items-center gap-2">
                                  <span className="text-muted small" style={{ fontSize: '10.5px' }}>Seq Order: {member.sequential_order || 1}</span>
                                  <button onClick={() => removeGroupMember(group.id, member.id)} className="btn btn-link text-danger p-0" style={{ fontSize: '12px' }}>
                                    &times;
                                  </button>
                                </div>
                              </div>
                            ))
                          ) : (
                            <p className="text-muted small mb-0">No members configured in this group.</p>
                          )}
                        </div>
                      </div>

                      {/* Add Member Dropdown */}
                      <div className="mt-auto pt-2">
                        {!activeGroupMemberSearch[group.id] ? (
                          <button onClick={() => setActiveGroupMemberSearch({ ...activeGroupMemberSearch, [group.id]: true })} className="btn btn-outline-success btn-sm w-100 py-1.5" style={{ fontSize: '11px' }}>
                            <i className="fas fa-plus me-1"></i> Add Member
                          </button>
                        ) : (
                          <div className="bg-light p-3 rounded">
                            <div className="d-flex justify-content-between align-items-center mb-2">
                              <span className="fw-bold small text-dark">Add Approver</span>
                              <button onClick={() => setActiveGroupMemberSearch({ ...activeGroupMemberSearch, [group.id]: false })} className="btn btn-link text-muted p-0 text-decoration-none small">&times; Close</button>
                            </div>
                            <div className="d-flex flex-column gap-1 max-vh-25 overflow-auto">
                              {users.filter(u => !group.members || !group.members.some(m => m.id === u.id)).map(u => (
                                <button key={u.id} onClick={() => addGroupMember(group.id, u.id)} className="btn btn-light btn-sm text-start py-1.5 px-2 border-0 w-100" style={{ fontSize: '11.5px' }}>
                                  <div className="fw-bold text-dark">{u.name}</div>
                                  <div className="text-muted" style={{ fontSize: '9.5px' }}>{u.email}</div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="col-12 text-center py-5 text-muted small">No approver groups configured. Click "+ Create Group" to start.</div>
              )}
            </div>
          )}

          {/* ANALYTICS TAB */}
          {currentTab === 'wf_analytics' && (
            <div className="row g-4">
              <div className="col-md-6">
                <div className="card border-0 shadow-sm p-4 bg-white">
                  <h6 className="fw-bold text-dark mb-3"><i className="fas fa-chart-line text-success me-2"></i>By Workflow Volume</h6>
                  <div className="table-responsive">
                    <table className="table table-sm table-hover align-middle">
                      <thead className="table-light">
                        <tr>
                          <th>Workflow</th>
                          <th>Total</th>
                          <th>Approved</th>
                          <th>Rejected</th>
                        </tr>
                      </thead>
                      <tbody>
                        {workflows.map(wf => {
                          const wfReqs = requests.filter(r => r.workflow_id === wf.id);
                          return (
                            <tr key={wf.id}>
                              <td className="small fw-semibold">{wf.name}</td>
                              <td>{wfReqs.length}</td>
                              <td className="text-success">{wfReqs.filter(r => r.status === 'approved').length}</td>
                              <td className="text-danger">{wfReqs.filter(r => r.status === 'rejected').length}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="col-md-6">
                <div className="card border-0 shadow-sm p-4 bg-white">
                  <h6 className="fw-bold text-dark mb-3"><i className="fas fa-history text-success me-2"></i>Approver Responses Speed</h6>
                  <div className="table-responsive">
                    <table className="table table-sm table-hover align-middle">
                      <thead className="table-light">
                        <tr>
                          <th>Approver</th>
                          <th>Decisions</th>
                          <th>Average Speed</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="small fw-semibold">Sarah Connor</td>
                          <td>14</td>
                          <td className="text-muted">1.8 hrs</td>
                        </tr>
                        <tr>
                          <td className="small fw-semibold">Elena Rostova</td>
                          <td>9</td>
                          <td className="text-muted">2.1 hrs</td>
                        </tr>
                        <tr>
                          <td className="small fw-semibold">David Miller</td>
                          <td>5</td>
                          <td className="text-muted">4.5 hrs</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="col-12">
                <div className="card border-0 shadow-sm p-4 bg-white">
                  <h6 className="fw-bold text-dark mb-3">Workflow Execution Timeline Feed</h6>
                  <div className="d-flex flex-column gap-3">
                    {activityLogs.map(log => (
                      <div key={log.id} className="d-flex gap-3 align-items-start border-bottom pb-3">
                        <div className="bg-success bg-opacity-10 text-success p-2 rounded-circle" style={{ fontSize: '11px' }}>
                          <i className="fas fa-history"></i>
                        </div>
                        <div className="text-start">
                          <p className="mb-0 text-dark small fw-semibold">{log.detail}</p>
                          <small className="text-muted" style={{ fontSize: '10.5px' }}>{new Date(log.created_at).toLocaleString()}</small>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* EMAIL ACTION PROCESSOR TAB */}
          {currentTab === 'wf_email_action' && (
            <div className="row justify-content-center">
              <div className="col-lg-6 col-md-8 col-12">
                <div className="card border-0 shadow-lg p-5 text-center bg-white" style={{ borderRadius: '24px' }}>
                  <div className="rounded-circle d-flex align-items-center justify-content-center mx-auto mb-4 bg-success bg-opacity-10" style={{ width: '80px', height: '80px', color: '#0E7C86' }}>
                    <i className="fas fa-envelope-open-text fs-2"></i>
                  </div>
                  <h4 className="fw-bold mb-2">Process Token Approval</h4>
                  <p className="text-muted small mb-4">Simulate or input a one-click notification action token to approve or reject a workflow stage instantly.</p>

                  <form onSubmit={handleProcessEmailToken}>
                    <div className="mb-3">
                      <input
                        type="text"
                        className="form-control text-center py-2 px-3"
                        placeholder="e.g. approve_4001 or reject_4001"
                        required
                        value={emailToken}
                        onChange={(e) => setEmailToken(e.target.value)}
                        style={{ borderRadius: '8px', fontSize: '13px' }}
                      />
                    </div>
                    <Button type="submit" className="btn-success w-100 py-2" loading={emailProcessingState === 'loading'}>
                      Validate & Process Link
                    </Button>
                  </form>

                  {emailProcessingState === 'success' && emailActionResult && (
                    <div className="alert alert-success mt-4 text-start small">
                      <h6 className="alert-heading fw-bold mb-1"><i className="fas fa-check-circle me-1"></i>Action Executed Successfully!</h6>
                      <p className="mb-1"><strong>Request:</strong> {emailActionResult.title}</p>
                      <p className="mb-1"><strong>Status:</strong> {emailActionResult.status}</p>
                      <p className="mb-0"><strong>Workflow Flow:</strong> {emailActionResult.workflow_name}</p>
                    </div>
                  )}

                  {emailProcessingState === 'error' && (
                    <div className="alert alert-danger mt-4 text-start small">
                      <h6 className="alert-heading fw-bold mb-1"><i className="fas fa-exclamation-triangle me-1"></i>Validation Error</h6>
                      <p className="mb-0">{emailActionError}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SETTINGS / OOO TAB */}
          {currentTab === 'wf_settings' && (
            <div className="row g-4 text-start">
              {/* Out Of Office */}
              <div className="col-lg-6 col-12">
                <div className="card border-0 shadow-sm p-4 bg-white h-100">
                  <div className="card-header bg-white border-0 p-0 mb-3">
                    <h6 className="fw-bold text-dark mb-1"><i className="fas fa-calendar-times text-success me-2"></i>Out of Office Availability</h6>
                    <p className="text-muted mb-0 small" style={{ fontSize: '11.5px' }}>Manage delegation dates so incoming stage tasks automatically fallback to backups.</p>
                  </div>
                  <form onSubmit={handleSaveOoo}>
                    <div className="mb-3">
                      <label className="form-label fw-bold text-muted small">Out of Office Until</label>
                      <input
                        type="datetime-local"
                        className="form-control"
                        value={oooUntil}
                        onChange={(e) => setOooUntil(e.target.value)}
                      />
                    </div>
                    <div className="mb-3">
                      <label className="form-label fw-bold text-muted small">Delegate Backup Approver</label>
                      <select
                        className="form-select"
                        value={delegateId}
                        onChange={(e) => setDelegateId(e.target.value)}
                      >
                        <option value="">Select fallback user...</option>
                        {users.filter(u => u.id !== userId).map(u => (
                          <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
                        ))}
                      </select>
                    </div>
                    <Button type="submit" loading={savingOoo} className="btn-success px-4">
                      Save Settings
                    </Button>
                  </form>
                </div>
              </div>

              {/* Standalone Broadcast Notification */}
              <div className="col-lg-6 col-12">
                <div className="card border-0 shadow-sm p-4 bg-white h-100">
                  <div className="card-header bg-white border-0 p-0 mb-3">
                    <h6 className="fw-bold text-dark mb-1"><i className="fas fa-bullhorn text-success me-2"></i>Standalone Broadcast Message</h6>
                    <p className="text-muted mb-0 small" style={{ fontSize: '11.5px' }}>Fire context-aware one-off or recurring messages, independent of workflows.</p>
                  </div>
                  <form onSubmit={handleSendStandalone}>
                    <div className="mb-3">
                      <label className="form-label fw-bold text-muted small">Recipients (comma-separated)</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="e.g. lead@comp.com, auditor@comp.com"
                        required
                        value={saToEmails}
                        onChange={(e) => setSaToEmails(e.target.value)}
                      />
                    </div>
                    <div className="mb-3">
                      <label className="form-label fw-bold text-muted small">Subject</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Compliance notification warning"
                        required
                        value={saSubject}
                        onChange={(e) => setSaSubject(e.target.value)}
                      />
                    </div>
                    <div className="mb-3">
                      <label className="form-label fw-bold text-muted small">Message Template</label>
                      <textarea
                        className="form-control"
                        rows="3"
                        placeholder="Supports placeholder variables resolved against context JSON below..."
                        required
                        value={saMessage}
                        onChange={(e) => setSaMessage(e.target.value)}
                      />
                    </div>
                    <div className="row g-2">
                      <div className="col-md-6 mb-3">
                        <label className="form-label fw-bold text-muted small">Repeat Interval (hours)</label>
                        <input
                          type="number"
                          className="form-control"
                          placeholder="e.g. 24"
                          value={saInterval}
                          onChange={(e) => setSaInterval(e.target.value)}
                        />
                      </div>
                      <div className="col-md-6 mb-3">
                        <label className="form-label fw-bold text-muted small">Max Reminders</label>
                        <input
                          type="number"
                          className="form-control"
                          placeholder="e.g. 5"
                          value={saMaxReminders}
                          onChange={(e) => setSaMaxReminders(e.target.value)}
                        />
                      </div>
                    </div>
                    <Button type="submit" className="btn-success px-4">
                      Send Broadcast
                    </Button>
                  </form>
                </div>
              </div>

              {/* Active Broadcasts */}
              {activeBroadcasts.length > 0 && (
                <div className="col-12">
                  <div className="card border-0 shadow-sm p-4 bg-white mt-4">
                    <h6 className="fw-bold text-dark mb-3">Active Recurring Messages</h6>
                    <div className="d-flex flex-column gap-2">
                      {activeBroadcasts.map(msg => (
                        <div key={msg.id} className="d-flex justify-content-between align-items-center bg-light p-3 rounded">
                          <div>
                            <div className="fw-bold text-dark">{msg.subject}</div>
                            <span className="text-muted small">To: {msg.to_emails?.join(', ')} | Every {msg.reminder_interval_hours}h</span>
                          </div>
                          <button onClick={() => handleDeactivateMessage(msg.id)} className="btn btn-outline-danger btn-sm" style={{ fontSize: '11px' }}>
                            Stop Broadcast
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* CREATE / EDIT WORKFLOW TEMPLATE WIZARD MODAL */}
      {showWfModal && (
        <div className="custom-modal-overlay">
          <div className="custom-modal-content" style={{ maxWidth: '900px' }}>
            <div className="custom-modal-header bg-white border-bottom-0 pt-4 px-4 pb-2">
              <h5 className="custom-modal-title fw-bold text-dark">
                {editingWfId ? 'Edit Workflow Template' : 'Create New Workflow'}
              </h5>
              <button className="custom-modal-close-btn" onClick={() => setShowWfModal(false)}>&times;</button>
            </div>
            <form onSubmit={handleWfSubmit}>
              <div className="custom-modal-body p-4 text-start" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
                <div className="row g-3">
                  <div className="col-md-6">
                    <label className="form-label fw-bold text-muted small">Workflow Name *</label>
                    <input type="text" className="form-control" required value={wfName} onChange={(e) => setWfName(e.target.value)} placeholder="e.g. High Value PR Flow" />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label fw-bold text-muted small">Workflow Type</label>
                    <select className="form-select" value={wfType} onChange={(e) => setWfType(e.target.value)}>
                      <option value="approval">Multi-stage Approval</option>
                      <option value="parallel">Parallel Approvals</option>
                      <option value="sequential">Strict Sequential</option>
                    </select>
                  </div>
                  <div className="col-12">
                    <label className="form-label fw-bold text-muted small">Description</label>
                    <textarea className="form-control" rows="2" value={wfDesc} onChange={(e) => setWfDesc(e.target.value)} placeholder="Brief summary of trigger conditions and scope..." />
                  </div>
                  <div className="col-md-4">
                    <label className="form-label fw-bold text-muted small">Notification Channel</label>
                    <select className="form-select" value={wfNotif} onChange={(e) => setWfNotif(e.target.value)}>
                      <option value="email">Email Only</option>
                      <option value="slack">Slack Integration</option>
                      <option value="both">Both Channels</option>
                    </select>
                  </div>
                  <div className="col-md-4">
                    <label className="form-label fw-bold text-muted small">Rejection Action</label>
                    <select className="form-select" value={wfRejectBehavior} onChange={(e) => setWfRejectBehavior(e.target.value)}>
                      <option value="stop">Stop Workflow Immediately</option>
                      <option value="resubmit">Request Resubmission</option>
                      <option value="continue">Skip & Continue Stage</option>
                    </select>
                  </div>
                  <div className="col-md-4">
                    <label className="form-label fw-bold text-muted small">Escalation Deadline (hours)</label>
                    <input type="number" className="form-control" value={wfEscalateHours} onChange={(e) => setWfEscalateHours(e.target.value)} />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label fw-bold text-muted small">Amount Threshold Limit (Optional)</label>
                    <input type="number" className="form-control" value={wfThreshold} onChange={(e) => setWfThreshold(e.target.value)} placeholder="e.g. 50000" />
                  </div>
                  <div className="col-md-6">
                    <label className="form-label fw-bold text-muted small">Auto-Approve Conditions (Optional JSON)</label>
                    <textarea className="form-control font-monospace" rows="2" value={wfConditions} onChange={(e) => setWfConditions(e.target.value)} placeholder='e.g. {"field": "status", "operator": "equals", "value": "verified"}' style={{ fontSize: '11.5px' }} />
                  </div>

                  {/* Stage Designer list */}
                  <div className="col-12 mt-4">
                    <div className="d-flex justify-content-between align-items-center mb-2 pb-2 border-bottom">
                      <h6 className="fw-bold text-dark mb-0">Workflow Stage Approval Pipeline</h6>
                      <button type="button" onClick={addStageRow} className="btn btn-outline-success btn-sm py-1" style={{ fontSize: '11.5px' }}>
                        <i className="fas fa-plus me-1"></i> Add Stage
                      </button>
                    </div>
                    <div className="d-flex flex-column gap-3">
                      {wfStages.map((stage, index) => (
                        <div key={index} className="card p-3 border rounded bg-light bg-opacity-75">
                          <div className="row g-2 align-items-center">
                            <div className="col-md-3">
                              <label className="form-label small fw-bold text-muted mb-1">Stage Name</label>
                              <input type="text" className="form-control form-control-sm" required value={stage.name} onChange={(e) => updateStageField(index, 'name', e.target.value)} />
                            </div>
                            <div className="col-md-3">
                              <label className="form-label small fw-bold text-muted mb-1">Approver Group</label>
                              <select className="form-select form-select-sm" required value={stage.approver_group_id} onChange={(e) => updateStageField(index, 'approver_group_id', Number(e.target.value))}>
                                <option value="">Select Group...</option>
                                {groups.map(g => (
                                  <option key={g.id} value={g.id}>{g.name}</option>
                                ))}
                              </select>
                            </div>
                            <div className="col-md-2">
                              <label className="form-label small fw-bold text-muted mb-1">Stage Type</label>
                              <select className="form-select form-select-sm" value={stage.type} onChange={(e) => updateStageField(index, 'type', e.target.value)}>
                                <option value="approval">Approval</option>
                                <option value="review">Review</option>
                                <option value="acknowledgement">Acknowledgement</option>
                                <option value="signature">Signature</option>
                              </select>
                            </div>
                            <div className="col-md-2">
                              <label className="form-label small fw-bold text-muted mb-1">Voting Rule</label>
                              <select className="form-select form-select-sm" value={stage.voting_rule} onChange={(e) => updateStageField(index, 'voting_rule', e.target.value)}>
                                <option value="any">Any (Single)</option>
                                <option value="all">Unanimous (All)</option>
                                <option value="sequential">Sequential</option>
                              </select>
                            </div>
                            <div className="col-md-1">
                              <label className="form-label small fw-bold text-muted mb-1">SLA (hrs)</label>
                              <input type="number" className="form-control form-control-sm" value={stage.sla_hours} onChange={(e) => updateStageField(index, 'sla_hours', Number(e.target.value))} />
                            </div>
                            <div className="col-md-1 text-end pt-3">
                              <button type="button" onClick={() => removeStageRow(index)} className="btn btn-outline-danger btn-sm p-1 border-0">
                                <i className="fas fa-trash-alt"></i>
                              </button>
                            </div>
                            <div className="col-12 mt-2">
                              <input type="text" className="form-control form-control-sm" placeholder="Additional instructions for this stage..." value={stage.instructions || ''} onChange={(e) => updateStageField(index, 'instructions', e.target.value)} />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
              <div className="custom-modal-footer gap-2">
                <button type="button" className="btn btn-outline-secondary px-3 py-1.5 small fw-semibold" onClick={() => setShowWfModal(false)} style={{ borderRadius: '8px', fontSize: '12px' }}>Cancel</button>
                <Button type="submit" className="btn-success px-4">
                  Save Template
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE NEW REQUEST MODAL */}
      {showReqModal && (
        <div className="custom-modal-overlay">
          <div className="custom-modal-content" style={{ maxWidth: '500px' }}>
            <div className="custom-modal-header bg-white border-bottom-0 pt-4 px-4 pb-2">
              <h5 className="custom-modal-title fw-bold text-dark">Trigger Workflow Request</h5>
              <button className="custom-modal-close-btn" onClick={() => setShowReqModal(false)}>&times;</button>
            </div>
            <form onSubmit={handleReqSubmit}>
              <div className="custom-modal-body p-4 text-start">
                <div className="mb-3">
                  <label className="form-label fw-bold text-muted small">Request Title *</label>
                  <input type="text" className="form-control" required value={reqTitle} onChange={(e) => setReqTitle(e.target.value)} placeholder="e.g. Stellar Forgings Onboarding Approval" />
                </div>
                <div className="mb-3">
                  <label className="form-label fw-bold text-muted small">Select Workflow Template *</label>
                  <select className="form-select" required value={reqWfId} onChange={(e) => setReqWfId(e.target.value)}>
                    <option value="">Choose Workflow...</option>
                    {workflows.map(wf => (
                      <option key={wf.id} value={wf.id}>{wf.name}</option>
                    ))}
                  </select>
                </div>
                <div className="mb-3">
                  <label className="form-label fw-bold text-muted small">Entity Details *</label>
                  <input type="text" className="form-control" required value={reqEntity} onChange={(e) => setReqEntity(e.target.value)} placeholder="e.g. Stellar Forgings Pvt Ltd" />
                </div>
                <div className="mb-3">
                  <label className="form-label fw-bold text-muted small">Amount (Optional)</label>
                  <input type="number" className="form-control" value={reqAmount} onChange={(e) => setReqAmount(e.target.value)} placeholder="e.g. 25000" />
                </div>
                <div className="mb-3">
                  <label className="form-label fw-bold text-muted small">Additional Context (Optional JSON)</label>
                  <textarea className="form-control font-monospace" rows="2" value={reqContext} onChange={(e) => setReqContext(e.target.value)} placeholder='e.g. {"region": "West", "urgency": "high"}' style={{ fontSize: '11.5px' }} />
                </div>
              </div>
              <div className="custom-modal-footer gap-2">
                <button type="button" className="btn btn-outline-secondary px-3 py-1.5 small fw-semibold" onClick={() => setShowReqModal(false)} style={{ borderRadius: '8px', fontSize: '12px' }}>Cancel</button>
                <Button type="submit" className="btn-success px-4">
                  Trigger Flow
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CREATE APPROVER GROUP MODAL */}
      {showGroupModal && (
        <div className="custom-modal-overlay">
          <div className="custom-modal-content" style={{ maxWidth: '400px' }}>
            <div className="custom-modal-header bg-white border-bottom-0 pt-4 px-4 pb-2">
              <h5 className="custom-modal-title fw-bold text-dark">Create Approver Group</h5>
              <button className="custom-modal-close-btn" onClick={() => setShowGroupModal(false)}>&times;</button>
            </div>
            <form onSubmit={handleGroupCreate}>
              <div className="custom-modal-body p-4 text-start">
                <div className="mb-3">
                  <label className="form-label fw-bold text-muted small">Group Name *</label>
                  <input type="text" className="form-control" required value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} placeholder="e.g. Compliance Auditors" />
                </div>
              </div>
              <div className="custom-modal-footer gap-2">
                <button type="button" className="btn btn-outline-secondary px-3 py-1.5 small fw-semibold" onClick={() => setShowGroupModal(false)} style={{ borderRadius: '8px', fontSize: '12px' }}>Cancel</button>
                <Button type="submit" className="btn-success px-4">
                  Create Group
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REQUEST DETAILS AND ACTIONS MODAL */}
      {selectedRequest && (
        <div className="custom-modal-overlay">
          <div className="custom-modal-content" style={{ maxWidth: '650px' }}>
            <div className="custom-modal-header bg-white border-bottom-0 pt-4 px-4 pb-2">
              <h5 className="custom-modal-title fw-bold text-dark">Request Details — #{selectedRequest.id}</h5>
              <button className="custom-modal-close-btn" onClick={() => setSelectedRequest(null)}>&times;</button>
            </div>
            <div className="custom-modal-body p-4 text-start" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
              <div className="mb-4">
                <h6 className="fw-bold text-dark mb-1">{selectedRequest.title}</h6>
                <p className="text-muted small mb-0">Workflow: <strong>{selectedRequest.workflow_name}</strong></p>
                <p className="text-muted small">Submitted: <strong>{new Date(selectedRequest.submitted_at).toLocaleString()}</strong></p>
              </div>

              <div className="row g-3 mb-4">
                <div className="col-6">
                  <div className="bg-light p-3 rounded">
                    <label className="text-muted small fw-bold text-uppercase d-block mb-1">Entity Details</label>
                    <span className="small text-dark fw-bold">{entityDetailsFor(selectedRequest)}</span>
                  </div>
                </div>
                <div className="col-6">
                  <div className="bg-light p-3 rounded">
                    <label className="text-muted small fw-bold text-uppercase d-block mb-1">Current State</label>
                    <span className={`badge ${selectedRequest.status === 'approved' ? 'bg-success text-white' :
                        selectedRequest.status === 'rejected' ? 'bg-danger text-white' : 'bg-warning text-dark'
                      } px-2 py-0.5 rounded small`}>
                      {selectedRequest.status}
                    </span>
                  </div>
                </div>
              </div>

              {/* Gate Entry Supervisor Hold & Discrepancy Approval */}
              {selectedRequest.request_type === 'gate_entry_approval' && (() => {
                const m = selectedRequest.request_metadata || {};
                const hasDiscrepancy = m.countedPackages != null && m.declaredPackages != null && String(m.countedPackages) !== String(m.declaredPackages);
                return (
                  <div className="mb-4">
                    <label className="text-muted small fw-bold text-uppercase d-block mb-2">Gate Consignment Review</label>
                    <div className="bg-light p-3 rounded mb-3">
                      <div className="row g-3">
                        <div className="col-6">
                          <span className="text-muted small d-block" style={{ fontSize: '11px' }}>ASN NUMBER</span>
                          <span className="fw-bold text-dark font-monospace">{m.asnNumber || (m.asn_number ? formatAsnNumber(m.asn_number) : '—')}</span>
                        </div>
                        <div className="col-6">
                          <span className="text-muted small d-block" style={{ fontSize: '11px' }}>PURCHASE ORDER</span>
                          <span className="fw-bold text-dark font-monospace">{m.poNumber || '—'}</span>
                        </div>
                        <div className="col-6">
                          <span className="text-muted small d-block" style={{ fontSize: '11px' }}>VENDOR NAME</span>
                          <span className="fw-bold text-dark">{m.vendorName || '—'}</span>
                        </div>
                        <div className="col-6">
                          <span className="text-muted small d-block" style={{ fontSize: '11px' }}>VEHICLE NUMBER</span>
                          <span className="fw-bold text-dark font-monospace">{m.vehicleNumber || '—'}</span>
                        </div>
                        <div className="col-6">
                          <span className="text-muted small d-block" style={{ fontSize: '11px' }}>PACKAGES DECLARED</span>
                          <span className="fw-bold text-dark fs-6">{m.declaredPackages ?? '—'}</span>
                        </div>
                        <div className="col-6">
                          <span className="text-muted small d-block" style={{ fontSize: '11px' }}>PACKAGES COUNTED AT GATE</span>
                          <span className={`fw-bold fs-6 ${hasDiscrepancy ? 'text-danger' : 'text-success'}`}>
                            {m.countedPackages ?? '—'}
                            {hasDiscrepancy && <span className="badge bg-danger ms-2" style={{ fontSize: '10px' }}>Mismatch</span>}
                          </span>
                        </div>
                      </div>
                    </div>
                    {selectedRequest.description && (
                      <div className="alert alert-warning py-2 px-3 small mb-0" style={{ fontSize: '12px' }}>
                        <i className="fas fa-exclamation-triangle me-1"></i>
                        <strong>Hold Note / Reason:</strong> {selectedRequest.description}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* A vendor's self-service request to change one already-approved document/attachment/answer */}
              {selectedRequest.request_type === 'vendor_change_request' && (
                <div className="mb-4">
                  {reviewLoading && <div className="text-muted small">Loading change request…</div>}
                  {reviewError && <div className="text-danger small">{reviewError}</div>}
                  {changeRequestDetail && (
                    <>
                      <label className="text-muted small fw-bold text-uppercase d-block mb-2">Reason given</label>
                      <div className="bg-light p-3 rounded mb-3 small text-dark">{changeRequestDetail.reason}</div>

                      <div className="row g-3">
                        <div className="col-6">
                          <label className="text-muted small fw-bold text-uppercase d-block mb-1">Current value</label>
                          <div className="border rounded p-2 small text-dark bg-light">{changeRequestDetail.oldValueSummary || '—'}</div>
                        </div>
                        <div className="col-6">
                          <label className="text-muted small fw-bold text-uppercase d-block mb-1">Proposed new value</label>
                          <div className="border rounded p-2 small text-dark bg-light">
                            {changeRequestDetail.newFileName ? (
                              <>
                                <div className="mb-1">{changeRequestDetail.newFileName}</div>
                                {changeRequestDetail.newFilePreviewUrl && (
                                  <button
                                    className="btn btn-sm btn-outline-primary"
                                    onClick={() => setViewerDoc({ previewUrl: changeRequestDetail.newFilePreviewUrl, docName: changeRequestDetail.newFileName })}
                                  >
                                    View
                                  </button>
                                )}
                              </>
                            ) : changeRequestDetail.newAnswerJson ? (
                              (() => {
                                try {
                                  const parsed = JSON.parse(changeRequestDetail.newAnswerJson);
                                  if (parsed.rows) return `${parsed.rows.length} row${parsed.rows.length === 1 ? '' : 's'}`;
                                  if (parsed.optionIds) return `Option id(s): ${parsed.optionIds.join(', ')}`;
                                  return parsed.textValue || '—';
                                } catch { return changeRequestDetail.newAnswerJson; }
                              })()
                            ) : '—'}
                          </div>
                        </div>
                      </div>

                      {/* The vendor's own submission-time OCR + Microvista check (see
                          VendorChangeRequestService.submit's document branch) — same badge/detail
                          markup as the Become-a-Supplier review below, so the reviewer sees this
                          without needing to re-download the file themselves. */}
                      {changeRequestDetail.newVerifyStatus && (
                        <div className="mt-3 pt-3 border-top small">
                          <label className="text-muted small fw-bold text-uppercase d-block mb-2">Vendor's verification check</label>
                          {changeRequestDetail.newVerifyStatus === 'verified' && (
                            <>
                              <span className="badge bg-success-subtle text-success">Verified — {changeRequestDetail.newVerifyMessage}</span>
                              {!!(changeRequestDetail.newVerifyDetails || []).length && (
                                <div className="row g-2 mt-2">
                                  {changeRequestDetail.newVerifyDetails.map((vd) => (
                                    <div className="col-6" key={vd.label}>
                                      <div className="text-muted" style={{ fontSize: '10px' }}>{vd.label}</div>
                                      <div className="small">{vd.value || '—'}</div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </>
                          )}
                          {changeRequestDetail.newVerifyStatus === 'error' && (
                            <span className="badge bg-danger-subtle text-danger">Could not verify — {changeRequestDetail.newVerifyMessage}</span>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Gate Entry approval / hold request */}
              {selectedRequest.request_type === 'gate_entry_approval' && (() => {
                const m = selectedRequest.request_metadata || {};
                return (
                  <div className="mb-4">
                    <label className="text-muted small fw-bold text-uppercase d-block mb-2">Gate Entry Details</label>
                    <div className="bg-light p-3 rounded mb-3">
                      <div className="row g-2 small">
                        <div className="col-6">
                          <span className="text-muted d-block" style={{ fontSize: '11px' }}>ASN NUMBER</span>
                          <span className="fw-bold text-dark">{m.asnNumber || m.asn_number || 'N/A'}</span>
                        </div>
                        <div className="col-6">
                          <span className="text-muted d-block" style={{ fontSize: '11px' }}>PO NUMBER</span>
                          <span className="fw-bold text-dark">{m.poNumber || 'N/A'}</span>
                        </div>
                        <div className="col-6">
                          <span className="text-muted d-block" style={{ fontSize: '11px' }}>SUPPLIER</span>
                          <span className="fw-bold text-dark">{m.vendorName || 'N/A'}</span>
                        </div>
                        <div className="col-6">
                          <span className="text-muted d-block" style={{ fontSize: '11px' }}>VEHICLE NUMBER</span>
                          <span className="fw-bold text-dark">{m.vehicleNumber || 'N/A'}</span>
                        </div>
                        <div className="col-6">
                          <span className="text-muted d-block" style={{ fontSize: '11px' }}>PACKAGES (COUNTED / DECLARED)</span>
                          <span className="fw-bold text-dark">{m.countedPackages ?? '—'} / {m.declaredPackages ?? '—'}</span>
                        </div>
                        <div className="col-6">
                          <span className="text-muted d-block" style={{ fontSize: '11px' }}>GATE ENTRY ID</span>
                          <span className="fw-bold text-dark">{m.gateEntryId ? `GE-${m.gateEntryId}` : 'N/A'}</span>
                        </div>
                      </div>
                    </div>
                    {selectedRequest.description && (
                      <div className="alert alert-warning py-2 px-3 small mb-0">
                        <i className="fas fa-info-circle me-1"></i> {selectedRequest.description}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* A vendor's service entry sheet, routed here from ServiceEntrySheetService.release() */}
              {selectedRequest.request_type === 'service_entry_sheet' && (
                <div className="mb-4">
                  {reviewLoading && <div className="text-muted small">Loading service entry sheet…</div>}
                  {reviewError && <div className="text-danger small">{reviewError}</div>}
                  {serviceEntrySheetDetail && (
                    <>
                      <div className="row g-3 mb-3">
                        <div className="col-6">
                          <label className="text-muted small fw-bold text-uppercase d-block mb-1">Service PO</label>
                          <div className="small text-dark fw-bold">{serviceEntrySheetDetail.poNumber}</div>
                        </div>
                        <div className="col-6">
                          <label className="text-muted small fw-bold text-uppercase d-block mb-1">Vendor</label>
                          <div className="small text-dark fw-bold">{serviceEntrySheetDetail.vendorName || '—'}</div>
                        </div>
                        <div className="col-6">
                          <label className="text-muted small fw-bold text-uppercase d-block mb-1">Service period</label>
                          <div className="small text-dark">{fmtDate(serviceEntrySheetDetail.fromDate)} – {fmtDate(serviceEntrySheetDetail.toDate)}</div>
                        </div>
                        <div className="col-6">
                          <label className="text-muted small fw-bold text-uppercase d-block mb-1">Invoice number</label>
                          <div className="small text-dark fw-bold">{serviceEntrySheetDetail.invoiceNumber || '—'}</div>
                        </div>
                        <div className="col-6">
                          <label className="text-muted small fw-bold text-uppercase d-block mb-1">Total</label>
                          <div className="small text-dark fw-bold">{fmtMoney(serviceEntrySheetDetail.total, serviceEntrySheetDetail.currency)}</div>
                        </div>
                      </div>
                      <label className="text-muted small fw-bold text-uppercase d-block mb-2">Entry sheet {serviceEntrySheetDetail.number} <StatusPill status={serviceEntrySheetDetail.status} /></label>
                      <LinesTable lines={serviceEntrySheetDetail.lines} currency={serviceEntrySheetDetail.currency} />
                      {serviceEntrySheetDetail.note && <p className="small text-muted mt-2 mb-0">Note from the vendor: {serviceEntrySheetDetail.note}</p>}
                      <FileLinks files={serviceEntrySheetDetail.files} onView={(f) => setViewerDoc({ previewUrl: `/api/service-entry/files/${f.id}`, docName: f.filename })} />
                      {serviceEntrySheetDetail.status === 'APPROVED' && (
                        <div className="alert alert-success py-2 small mt-3 mb-0"><SapNumbers sheet={serviceEntrySheetDetail} /></div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Become-a-Supplier applications: full document set + extracted/verified fields */}
              {selectedRequest.request_type === 'vendor_registration' && (
                <div className="mb-4">
                  {reviewLoading && <div className="text-muted small">Loading application details…</div>}
                  {reviewError && <div className="text-danger small">{reviewError}</div>}
                  {reviewDetails && (
                    <>
                      <label className="text-muted small fw-bold text-uppercase d-block mb-2">Applicant</label>
                      <div className="bg-light p-3 rounded mb-3">
                        <div className="fw-bold text-dark">
                          {reviewDetails.registration.contactName}
                          <span className="text-muted fw-normal small ms-1">({reviewDetails.registration.designation})</span>
                        </div>
                        <div className="small text-muted">
                          <Masked entity="supplier_registration" id={reviewDetails.registration.id} field="email" value={reviewDetails.registration.email} />
                          {' · '}
                          <Masked entity="supplier_registration" id={reviewDetails.registration.id} field="phone" value={reviewDetails.registration.phone} />
                        </div>
                        {reviewDetails.registration.contact2Name && (
                          <div className="small text-muted mt-1">
                            Also: {reviewDetails.registration.contact2Name} ({reviewDetails.registration.contact2Role}) — <Masked entity="supplier_registration" id={reviewDetails.registration.id} field="contact2Email" value={reviewDetails.registration.contact2Email} />
                          </div>
                        )}
                        <div className="row small g-2 mt-2">
                          <div className="col-4">
                            <div className="text-muted" style={{ fontSize: '10px' }}>PAN</div>
                            <div className="fw-bold text-dark"><Masked entity="supplier_registration" id={reviewDetails.registration.id} field="panNumber" value={reviewDetails.registration.panNumber} /></div>
                          </div>
                          <div className="col-4">
                            <div className="text-muted" style={{ fontSize: '10px' }}>GST</div>
                            <div className="fw-bold text-dark">{reviewDetails.registration.gstNumber || '—'}</div>
                          </div>
                          <div className="col-4">
                            <div className="text-muted" style={{ fontSize: '10px' }}>CIN</div>
                            <div className="fw-bold text-dark">{reviewDetails.registration.cinNumber || '—'}</div>
                          </div>
                        </div>
                      </div>

                      <label className="text-muted small fw-bold text-uppercase d-block mb-2">Documents</label>
                      <div className="d-flex flex-column gap-2">
                        {(reviewDetails.documents || []).map((d) => {
                          const isOpen = expandedDocType === d.docType;
                          return (
                            <div key={d.docType} className="border rounded p-2 bg-light">
                              <div className="d-flex justify-content-between align-items-center">
                                <div>
                                  <div className="small fw-bold text-dark">{d.docName}</div>
                                  <div className="text-muted" style={{ fontSize: '11px' }}>
                                    {d.fileName}
                                    {d.verifyStatus === 'verified' && <span className="badge bg-success-subtle text-success ms-2">Verified</span>}
                                    {d.verifyStatus === 'error' && <span className="badge bg-danger-subtle text-danger ms-2">Not verified</span>}
                                  </div>
                                </div>
                                <div className="d-flex gap-2">
                                  {d.previewUrl && (
                                    <button
                                      type="button"
                                      className="btn btn-light btn-sm border text-success fw-bold"
                                      style={{ fontSize: '11px' }}
                                      onClick={() => handleViewDocument(d)}
                                    >
                                      View
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="btn btn-light btn-sm border fw-bold"
                                    style={{ fontSize: '11px' }}
                                    onClick={() => setExpandedDocType(isOpen ? null : d.docType)}
                                  >
                                    {isOpen ? 'Hide details' : 'Details'}
                                  </button>
                                </div>
                              </div>
                              {isOpen && (
                                <div className="mt-2 pt-2 border-top">
                                  <div className="row g-2">
                                    {(d.fields || []).map((f) => (
                                      <div className="col-6" key={f.key}>
                                        <div className="text-muted" style={{ fontSize: '10px' }}>{f.label}</div>
                                        <div className="small fw-bold text-dark">
                                          {f.value || '—'}
                                          {isExpiredDocField(f) && <span className="badge bg-danger-subtle text-danger ms-2">Expired</span>}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                  {d.verifyKind && (
                                    <div className="mt-2 pt-2 border-top small">
                                      {d.verifyStatus === 'verified' && (
                                        <>
                                          <span className="badge bg-success-subtle text-success">Verified — {d.verifyMessage}</span>
                                          {!!(d.verifyDetails || []).length && (
                                            <div className="row g-2 mt-2">
                                              {d.verifyDetails.map((vd) => (
                                                <div className="col-6" key={vd.label}>
                                                  <div className="text-muted" style={{ fontSize: '10px' }}>{vd.label}</div>
                                                  <div className="small">{vd.value || '—'}</div>
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                        </>
                                      )}
                                      {d.verifyStatus === 'error' && (
                                        <span className="badge bg-danger-subtle text-danger">Could not verify — {d.verifyMessage}</span>
                                      )}
                                      {!d.verifyStatus && <span className="text-muted">Not verified yet.</span>}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {!!(reviewDetails.attachments || []).length && (
                        <div className="mt-3">
                          <label className="text-muted small fw-bold text-uppercase d-block mb-2">Other documents</label>
                          <div className="d-flex flex-column gap-2">
                            {reviewDetails.attachments.map((a) => (
                              <div key={a.id} className="border rounded p-2 bg-light d-flex justify-content-between align-items-center">
                                <div className="small fw-bold text-dark">{a.fileName}</div>
                                {a.previewUrl && (
                                  <button
                                    type="button"
                                    className="btn btn-light btn-sm border text-success fw-bold"
                                    style={{ fontSize: '11px' }}
                                    onClick={() => handleViewDocument({ previewUrl: a.previewUrl, docName: a.fileName })}
                                  >
                                    View
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {!!(reviewDetails.dynamicAnswers || []).length && (
                        <>
                          <label className="text-muted small fw-bold text-uppercase d-block mb-2 mt-3">Additional Questions</label>
                          <div className="d-flex flex-column gap-2">
                            {reviewDetails.dynamicAnswers.map((a) => (
                              <div key={a.questionId} className="bg-light p-2 rounded">
                                <div className="small fw-bold text-dark">{a.prompt}</div>
                                {a.questionType === 'table' ? (
                                  <div className="mt-1">
                                    {(a.rows || []).length ? (
                                      <div className="table-responsive">
                                        <table className="table table-sm table-bordered mb-0 bg-white" style={{ fontSize: 12 }}>
                                          <thead className="table-light">
                                            <tr>{(a.columnLabels || []).map((c) => <th key={c}>{c}</th>)}</tr>
                                          </thead>
                                          <tbody>
                                            {a.rows.map((row, i) => (
                                              <tr key={i}>{(a.columnLabels || []).map((c) => <td key={c}>{row[c] || '—'}</td>)}</tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    ) : <span className="small text-muted">—</span>}
                                  </div>
                                ) : a.selectedLabels && a.selectedLabels.length ? (
                                  <div className="small text-muted">{a.selectedLabels.join(', ')}</div>
                                ) : a.previewUrl ? (
                                  <div className="d-flex align-items-center gap-2 mt-1">
                                    <span className="small text-muted">{a.textValue || 'File attached'}</span>
                                    <button
                                      type="button"
                                      className="btn btn-light btn-sm border text-success fw-bold"
                                      style={{ fontSize: '11px' }}
                                      onClick={() => handleViewDocument({ previewUrl: a.previewUrl, docName: a.prompt })}
                                    >
                                      View
                                    </button>
                                  </div>
                                ) : (
                                  <div className="small text-muted">{a.textValue || '—'}</div>
                                )}
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Action History timeline */}
              <div className="mb-4">
                <label className="text-muted small fw-bold text-uppercase d-block mb-2">Audit History</label>
                <div className="d-flex flex-column gap-3">
                  {selectedRequest.history && selectedRequest.history.map((h, idx) => (
                    <div key={idx} className="d-flex gap-2 align-items-start border-start border-2 ps-3 pb-2 ms-2">
                      <div className="text-start">
                        <div className="small fw-bold text-dark">{h.user_name} <span className="badge bg-light text-muted fw-normal ms-2" style={{ fontSize: '10px' }}>{h.action}</span></div>
                        <p className="mb-0 text-muted small" style={{ fontSize: '11.5px' }}>{h.comment}</p>
                        <small className="text-muted" style={{ fontSize: '10px' }}>{new Date(h.created_at || new Date()).toLocaleString()}</small>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Document types, per company code. The Approval Manager stage only routes the
                  vendor to one or both company teams; each company team then separately decides
                  Product/Service/etc. for ONLY its own company (see pendingGroupName /
                  isApprovalManagerStage / teamCompanyCode above). The fallback (neither stage name
                  matched) keeps the old "decide for every company at once" behavior, for any
                  in-flight request still running under the previous single-stage config. */}
              {selectedRequest.request_type === 'vendor_registration' && reviewDetails && (
                <div className="mb-4">
                  {isApprovalManagerStage ? (
                    <>
                      <label className="text-muted small fw-bold text-uppercase d-block mb-2">Route To Company Team(s)</label>
                      <div className="bg-light p-3 rounded">
                        <div className="d-flex flex-column gap-2">
                          {VENDOR_COMPANY_CODES.map((cc) => (
                            <label key={cc} className="d-flex align-items-center gap-2 small fw-bold text-dark mb-0">
                              <input
                                type="checkbox"
                                checked={routingCompanyCodes.includes(cc)}
                                onChange={(e) => {
                                  setRoutingCompanyCodes((prev) => (
                                    e.target.checked ? [...new Set([...prev, cc])] : prev.filter((c) => c !== cc)
                                  ));
                                  setVendorCategoryError('');
                                }}
                              />
                              {companyLabel(cc)}
                            </label>
                          ))}
                        </div>
                        <div className="text-muted mt-2" style={{ fontSize: '11.5px' }}>
                          Pick which company approval team(s) this vendor should be routed to. Each team will
                          separately decide the vendor's document types for its own company.
                        </div>
                        {vendorCategoryError && <div className="text-danger small mt-2">{vendorCategoryError}</div>}
                      </div>
                    </>
                  ) : (
                    <>
                      <label className="text-muted small fw-bold text-uppercase d-block mb-2">Document Types</label>
                      {(() => {
                        const companiesToShow = teamCompanyCode ? [teamCompanyCode] : VENDOR_COMPANY_CODES;
                        const decided = companiesToShow.filter((cc) =>
                          (reviewDetails.documentTypeSelections || []).some((s) => s.companyCode === cc)
                        );
                        const undecided = companiesToShow.filter((cc) => !decided.includes(cc));
                        return (
                          <>
                            {decided.length > 0 && (
                              <div className="bg-light p-3 rounded small mb-2">
                                {decided.map((cc) => {
                                  const picks = reviewDetails.documentTypeSelections.filter((s) => s.companyCode === cc);
                                  const types = [...new Set(picks.flatMap((s) => displayGroupsFor(s.classification)))];
                                  const taxKeyJoined = picks.find((s) => s.withholdingTaxKey)?.withholdingTaxKey;
                                  const taxKeyList = taxKeyJoined ? taxKeyJoined.split(',').map((k) => k.trim()).filter(Boolean) : [];
                                  return (
                                    <div key={cc} className="mb-3">
                                      <div className="text-muted fw-bold mb-1" style={{ fontSize: '11px' }}>{companyLabel(cc)}</div>
                                      <div className="d-flex flex-wrap gap-2">
                                        {types.map((g) => (
                                          <span key={g} className="badge bg-success bg-opacity-10 text-success border border-success border-opacity-25 px-3 py-2">
                                            {vendorTypeLabel(g) || g}
                                          </span>
                                        ))}
                                      </div>
                                      {taxKeyList.length > 0 && (
                                        <div className="d-flex flex-wrap gap-1 mt-1">
                                          {taxKeyList.map((k) => (
                                            <span key={k} className="badge bg-secondary bg-opacity-10 text-secondary border border-secondary border-opacity-25" style={{ fontSize: '10.5px' }}>
                                              TDS {k}
                                            </span>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                                <div className="text-muted mt-2" style={{ fontSize: '11.5px' }}>
                                  Already decided by this company's approval team.
                                </div>
                              </div>
                            )}
                            {undecided.length > 0 && (
                              <div className="bg-light p-3 rounded">
                                {undecided.map((cc) => (
                                  <div key={cc} className="mb-3">
                                    <div className="text-muted fw-bold mb-1" style={{ fontSize: '11px' }}>{companyLabel(cc)}</div>
                                    <div className="d-flex flex-wrap gap-2">
                                      {(() => {
                                        // One button per vendor type, not per code — picking "Product" grants
                                        // every code classified as Product for this company (e.g. NB and ZNB
                                        // both, for company 1000) in one action.
                                        const groups = {};
                                        for (const dt of (vendorDocTypeMenu[cc] || [])) {
                                          for (const key of displayGroupsFor(dt.classification)) {
                                            (groups[key] = groups[key] || []).push(dt.code);
                                          }
                                        }
                                        return VENDOR_TYPE_ORDER
                                          .filter((classification) => groups[classification])
                                          .map((classification) => {
                                            const codes = groups[classification];
                                            const cur = vendorDocTypeChoice[cc] || [];
                                            const active = codes.every((c) => cur.includes(c));
                                            return (
                                              <button
                                                key={classification}
                                                type="button"
                                                className={`btn btn-sm ${active ? 'btn-success' : 'btn-outline-secondary'}`}
                                                onClick={() => {
                                                  setVendorDocTypeChoice((prev) => {
                                                    const prevCur = prev[cc] || [];
                                                    const allSelected = codes.every((c) => prevCur.includes(c));
                                                    return {
                                                      ...prev,
                                                      [cc]: allSelected
                                                        ? prevCur.filter((v) => !codes.includes(v))
                                                        : [...new Set([...prevCur, ...codes])],
                                                    };
                                                  });
                                                  setVendorCategoryError('');
                                                }}
                                              >
                                                {vendorTypeLabel(classification) || classification}
                                              </button>
                                            );
                                          });
                                      })()}
                                      {(vendorDocTypeMenu[cc] || []).length === 0 && (
                                        <span className="text-muted small">Loading…</span>
                                      )}
                                    </div>
                                  </div>
                                ))}
                                <div className="text-muted" style={{ fontSize: '11.5px' }}>
                                  Not yet decided — pick one or more per company, required before this request can be approved.
                                </div>
                                {undecided.some(companyHasServiceSelected) && (
                                  tdsExemptClaimed && tdsExemptDecision !== 'rejected' ? (
                                    <div className="mt-3 p-3 border rounded bg-light">
                                      <label className="form-label fw-bold text-muted small d-block">TDS exemption claimed</label>
                                      <p className="small mb-2">
                                        This vendor says they're exempt from TDS and uploaded a tax-exemption
                                        certificate. Check it, then accept (no TDS will be applied) or reject
                                        (you'll pick the withholding tax section instead, right below).
                                      </p>
                                      {tdsExemptFileUrl ? (
                                        <a href={tdsExemptFileUrl} target="_blank" rel="noreferrer" className="btn btn-sm btn-outline-secondary mb-2">
                                          View exemption certificate
                                        </a>
                                      ) : (
                                        <div className="small text-danger mb-2">No certificate was uploaded — reject and pick a section instead.</div>
                                      )}
                                      <div className="d-flex gap-2">
                                        <button
                                          type="button"
                                          className={`btn btn-sm ${tdsExemptDecision === 'approved' ? 'btn-success' : 'btn-outline-success'}`}
                                          onClick={() => setTdsExemptDecision('approved')}
                                        >
                                          {tdsExemptDecision === 'approved' ? 'Exemption accepted ✓' : 'Accept exemption'}
                                        </button>
                                        <button
                                          type="button"
                                          className="btn btn-sm btn-outline-danger"
                                          onClick={() => setTdsExemptDecision('rejected')}
                                        >
                                          Reject exemption
                                        </button>
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="mt-3">
                                      <label className="form-label fw-bold text-muted small">Official Withholding Tax Key(s)</label>
                                      <select
                                        multiple
                                        className="form-select"
                                        value={withholdingTaxKeys}
                                        onChange={(e) => setWithholdingTaxKeys(Array.from(e.target.selectedOptions, (o) => o.value))}
                                      >
                                        {WITHHOLDING_TAX_KEYS.map(({ code, label }) => (
                                          <option key={code} value={code}>{label}</option>
                                        ))}
                                      </select>
                                      <div className="text-muted mt-1" style={{ fontSize: '11px' }}>
                                        Hold Ctrl/Cmd to select more than one section.
                                      </div>
                                    </div>
                                  )
                                )}
                                {vendorCategoryError && <div className="text-danger small mt-2">{vendorCategoryError}</div>}
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </>
                  )}
                </div>
              )}

              {/* Stages already resolved before the active one. Without this, a multi-stage
                  workflow whose stages share the same approver group (e.g. PR Approval's
                  "Review" then "Stage 2", both on the same group) looks like an approver's vote
                  vanished the moment the request moves on — the next stage lists the same names
                  as "Pending" again with nothing showing the earlier stage was already decided. */}
              {selectedRequest?.stages
                ?.filter(s => s.stage_order < selectedRequest.current_stage)
                .sort((a, b) => a.stage_order - b.stage_order)
                .map(s => (
                  <div key={s.id} className="mb-3">
                    <label className="text-muted small fw-bold text-uppercase d-block mb-2">
                      {s.stage_name || `Stage ${s.stage_order + 1}`}
                      <span className={`badge ${s.status === 'approved' ? 'bg-success' : 'bg-danger'} bg-opacity-10 ${s.status === 'approved' ? 'text-success' : 'text-danger'} border ${s.status === 'approved' ? 'border-success' : 'border-danger'} border-opacity-25 ms-2 fw-normal text-lowercase`} style={{ fontSize: '10px' }}>
                        {s.status === 'approved' ? 'approved' : s.status}
                      </span>
                    </label>
                    <div className="d-flex flex-column gap-2">
                      {(s.actions || []).map(a => (
                        <div key={a.id} className="d-flex align-items-start justify-content-between bg-light p-2 rounded">
                          <div className="text-start">
                            <div className="small fw-bold text-dark">
                              {a.approver_name || (a.approver_id === userId ? 'You' : `User ${a.approver_id}`)}
                            </div>
                            {a.comment && (
                              <p className="mb-0 text-muted small" style={{ fontSize: '11.5px' }}>{a.comment}</p>
                            )}
                            <small className="text-muted" style={{ fontSize: '10px' }}>
                              {new Date(a.acted_at).toLocaleString()}
                            </small>
                          </div>
                          <span className={`badge ${a.decision === 'approved' ? 'bg-success' : 'bg-danger'} bg-opacity-10 ${a.decision === 'approved' ? 'text-success' : 'text-danger'} border ${a.decision === 'approved' ? 'border-success' : 'border-danger'} border-opacity-25 px-2 py-1 flex-shrink-0`} style={{ fontSize: '10px' }}>
                            {a.decision === 'approved' ? 'Approved' : 'Rejected'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

              {/* Current stage's approval trail — who in the group has voted, their comment and
                  when, plus who's still outstanding. Visible to everyone in the trail, not just
                  whoever hasn't voted yet, so a "unanimous"/"sequential" group can see progress
                  instead of just a flat "pending". */}
              {activeStage && activeStageMembers.length > 1 && (
                <div className="mb-4">
                  <label className="text-muted small fw-bold text-uppercase d-block mb-2">
                    Approval Progress
                    {activeStage.voting_rule && (
                      <span className="badge bg-light text-muted fw-normal ms-2 text-lowercase" style={{ fontSize: '10px' }}>
                        {activeStage.voting_rule === 'all' ? 'unanimous' : activeStage.voting_rule}
                      </span>
                    )}
                  </label>
                  <div className="d-flex flex-column gap-2">
                    {[...activeStageMembers]
                      .sort((a, b) => (a.sequential_order || 0) - (b.sequential_order || 0))
                      .map((member) => {
                        const vote = activeStageActions.find(a => a.approver_id === member.user_id);
                        const isMe = member.user_id === userId;
                        return (
                          <div key={member.user_id} className="d-flex align-items-start justify-content-between bg-light p-2 rounded">
                            <div className="text-start">
                              <div className="small fw-bold text-dark">
                                {member.name}{isMe && <span className="text-muted fw-normal"> (you)</span>}
                              </div>
                              {vote?.comment && (
                                <p className="mb-0 text-muted small" style={{ fontSize: '11.5px' }}>{vote.comment}</p>
                              )}
                              {vote && (
                                <small className="text-muted" style={{ fontSize: '10px' }}>
                                  {new Date(vote.acted_at).toLocaleString()}
                                </small>
                              )}
                            </div>
                            {vote ? (
                              <span className={`badge ${vote.decision === 'approved' ? 'bg-success' : 'bg-danger'} bg-opacity-10 ${vote.decision === 'approved' ? 'text-success' : 'text-danger'} border ${vote.decision === 'approved' ? 'border-success' : 'border-danger'} border-opacity-25 px-2 py-1 flex-shrink-0`} style={{ fontSize: '10px' }}>
                                {vote.decision === 'approved' ? 'Approved' : 'Rejected'}
                              </span>
                            ) : (
                              <span className="badge bg-warning bg-opacity-10 text-warning border border-warning border-opacity-25 px-2 py-1 flex-shrink-0" style={{ fontSize: '10px' }}>
                                Pending
                              </span>
                            )}
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Approve / Reject Controls */}
              {selectedRequest.request_type === 'customer_application' && (
                <div className="alert alert-info small mt-3 mb-0">
                  Decided in Customer Master: open {selectedRequest.request_metadata?.request_no || 'the application'} there to check the documents and answers, complete the record, and approve or reject.
                  {isEmployee && <button type="button" className="btn btn-link btn-sm p-0 ms-2 align-baseline" onClick={() => { setSelectedRequest(null); onNavigate?.('customer'); }}>Open Customer Master</button>}
                </div>
              )}
              {selectedRequest.status === 'pending' && selectedRequest.request_type !== 'customer_application' && access.can('admin-workflows', 'decide') && (
                myStageAction ? (
                  <div className="border-top pt-3 mt-3">
                    <div className="bg-light p-3 rounded small">
                      <span className={`badge ${myStageAction.decision === 'approved' ? 'bg-success' : 'bg-danger'} bg-opacity-10 ${myStageAction.decision === 'approved' ? 'text-success' : 'text-danger'} border ${myStageAction.decision === 'approved' ? 'border-success' : 'border-danger'} border-opacity-25 px-3 py-2`}>
                        You already {myStageAction.decision === 'approved' ? 'approved' : 'rejected'} this stage
                      </span>
                      <div className="text-muted mt-2" style={{ fontSize: '11.5px' }}>
                        {outstandingApprovers.length > 0
                          ? `Waiting on ${outstandingApprovers.map(m => m.name).join(', ')} before this stage moves on.`
                          : 'Waiting for the stage to finish processing.'}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="border-top pt-3 mt-3">
                    {actionError && <div className="alert alert-danger py-2 small mb-3">{actionError}</div>}
                    <label className="form-label fw-bold text-muted small">Approval / Rejection Comment *</label>
                    <textarea className="form-control mb-3" rows="2" placeholder="Provide feedback notes..." value={actionComment} onChange={(e) => setActionComment(e.target.value)} required />
                    <div className="d-flex gap-2">
                      <button onClick={handleApproveClick} disabled={decidingCategory} className="btn btn-success flex-grow-1 py-2 fw-bold" style={{ backgroundColor: '#293383', borderColor: '#293383' }}>
                        <i className="fas fa-check-circle me-1"></i> {decidingCategory ? 'Saving…' : 'Approve Stage'}
                      </button>
                      <button onClick={() => processRequestAction('reject')} className="btn btn-danger flex-grow-1 py-2 fw-bold">
                        <i className="fas fa-times-circle me-1"></i> Reject Request
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      )}

      <SecureDocumentViewer
        show={!!viewerDoc}
        fetchUrl={viewerDoc?.previewUrl}
        title={viewerDoc?.docName}
        onClose={() => setViewerDoc(null)}
      />

      {mappingWorkflowRequest && (
        <MaterialMappingVerificationModal 
          request={mappingWorkflowRequest} 
          onClose={() => setMappingWorkflowRequest(null)}
          onSave={() => {
            const req = mappingWorkflowRequest;
            setMappingWorkflowRequest(null);
            setSelectedRequest(req);
          }}
        />
      )}
    </div>
  );
};

export default AdminWorkflows;
