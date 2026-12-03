package com.example.multimedia.file_upload_api.service.customer;

import com.example.multimedia.file_upload_api.dto.ServiceResponse;
import com.example.multimedia.file_upload_api.entity.CompanyDetails;
import com.example.multimedia.file_upload_api.entity.FinancialTermsCustomer;
import com.example.multimedia.file_upload_api.entity.UserDetail;
import com.example.multimedia.file_upload_api.entity.customer.CustomerBpProfile;
import com.example.multimedia.file_upload_api.entity.customer.CustomerCompanyCodeData;
import com.example.multimedia.file_upload_api.entity.customer.CustomerSalesAreaData;
import com.example.multimedia.file_upload_api.repository.CompanyDetailsRepository;
import com.example.multimedia.file_upload_api.repository.FinancialTermsCustomerRepository;
import com.example.multimedia.file_upload_api.repository.customer.CustomerBpProfileRepository;
import com.example.multimedia.file_upload_api.repository.customer.CustomerCompanyCodeDataRepository;
import com.example.multimedia.file_upload_api.repository.customer.CustomerSalesAreaDataRepository;
import com.example.multimedia.file_upload_api.service.CompanyDirectoryMappingService;
import com.example.multimedia.file_upload_api.service.CurrentUserService;
import com.example.multimedia.file_upload_api.util.BpFieldCatalog;
import com.example.multimedia.file_upload_api.util.BpFieldCatalog.FieldDef;
import com.example.multimedia.file_upload_api.util.BpFieldCatalog.LookupType;
import com.example.multimedia.file_upload_api.utils.AppConstants;
import com.example.multimedia.file_upload_api.utils.ServiceControllerUtils;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Customer master: the SAP business partner data of a customer, in three sections.
 *
 * General data (one per customer), company code data (one per company code) and sales area data
 * (one per sales area). The fields of each section are defined in BpFieldCatalog and every one is
 * optional, apart from the keys that say which company code or sales area the data is for.
 *
 * Values are checked against the SAP tables loaded into the portal: a field with a check table
 * accepts only a value of that table, as long as the table has been uploaded. A sales office must
 * be assigned to the sales area and a sales group to the sales office, where SAP's assignments
 * were uploaded.
 */
@Service
public class CustomerMasterService {

    private static final Logger logger = LoggerFactory.getLogger(CustomerMasterService.class);
    private static final String CUSTOMER = "customer";
    private static final List<String> GROUP_FIELDS = Arrays.asList("KVGR1", "KVGR2", "KVGR3", "KVGR4", "KVGR5");
    /** Sales area fields that have their own column in customer_sales_area_data. */
    private static final List<String> SALES_AREA_COLUMNS = Arrays.asList("VKORG", "VTWEG", "SPART", "BZIRK", "KDGRP", "VKBUR", "VKGRP",
            "KVGR1", "KVGR2", "KVGR3", "KVGR4", "KVGR5");
    private static final TypeReference<LinkedHashMap<String, String>> MAP_TYPE = new TypeReference<>() {
    };

    @Autowired
    private CompanyDetailsRepository companyDetailsRepository;
    @Autowired
    private FinancialTermsCustomerRepository financialTermsCustomerRepository;
    @Autowired
    private CustomerBpProfileRepository profileRepository;
    @Autowired
    private CustomerCompanyCodeDataRepository companyCodeRepository;
    @Autowired
    private CustomerSalesAreaDataRepository salesAreaRepository;
    @Autowired
    private CompanyDirectoryMappingService companyDirectoryMappingService;
    @Autowired
    private SapLookupService sapLookupService;
    @Autowired
    private CustomerGroupRuleService customerGroupRuleService;
    @Autowired
    private CurrentUserService currentUserService;
    @Autowired
    private ServiceControllerUtils serviceControllerUtils;
    @Autowired
    private ObjectMapper objectMapper;

    /** A problem with what the user sent; its message is shown to the user as it is. */
    private static class InvalidDataException extends RuntimeException {
        InvalidDataException(String message) {
            super(message);
        }
    }

    // ------------------------------------------------------------------ catalog

    public ServiceResponse fields() {
        ServiceResponse response = new ServiceResponse();
        try {
            Long adminId = currentUserService.getOwningSuperAdminId();
            Map<String, List<Map<String, Object>>> sections = new LinkedHashMap<>();
            for (FieldDef f : BpFieldCatalog.FIELDS) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("key", f.key());
                m.put("label", f.label());
                m.put("group", f.group());
                m.put("sapTable", f.sapTable());
                m.put("type", f.type());
                m.put("lookup", f.lookup());
                m.put("maxLength", f.maxLength());
                m.put("options", f.options());
                sections.computeIfAbsent(f.section(), k -> new ArrayList<>()).add(m);
            }
            List<Map<String, Object>> types = new ArrayList<>();
            for (LookupType t : BpFieldCatalog.LOOKUP_TYPES.values()) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("key", t.key());
                m.put("label", t.label());
                m.put("sapTable", t.sapTable());
                m.put("parentField", t.parentField());
                types.add(m);
            }
            response.addData("sections", sections);
            response.addData("lookupTypes", types);
            response.addData("lookups", sapLookupService.activeLookups(adminId));
            response.addData("salesAreas", sapLookupService.activeSalesAreas(adminId));
            response.addData("groupRulesAvailable", customerGroupRuleService.hasRules());
            return ok(response, "Customer master fields");
        } catch (Exception e) {
            return failed(response, "read the customer master fields", e);
        }
    }

    // ------------------------------------------------------------------ read

    @Transactional(readOnly = true)
    public ServiceResponse customers() {
        ServiceResponse response = new ServiceResponse();
        try {
            Long adminId = currentUserService.getOwningSuperAdminId();
            Map<Long, CustomerBpProfile> profiles = new HashMap<>();
            for (CustomerBpProfile p : profileRepository.findBySuperAdminId(adminId)) {
                profiles.put(p.getCompany().getCompanyId(), p);
            }
            List<Map<String, Object>> list = companyDirectoryMappingService.buildCompanyMapList(adminId, CUSTOMER);
            for (Map<String, Object> c : list) {
                CustomerBpProfile p = profiles.get((Long) c.get("companyId"));
                c.put("sapCustomerNumber", p == null ? null : p.getSapCustomerNumber());
                c.put("hasGeneralData", p != null && p.getGeneralDataJson() != null);
                c.put("companyCodes", p == null ? 0 : companyCodeRepository.countByProfile_CustomerBpProfileId(p.getCustomerBpProfileId()));
                c.put("salesAreas", p == null ? 0 : salesAreaRepository.countByProfile_CustomerBpProfileId(p.getCustomerBpProfileId()));
            }
            response.addData("customers", list);
            return ok(response, "Customers retrieved successfully");
        } catch (Exception e) {
            return failed(response, "read the customers", e);
        }
    }

    @Transactional(readOnly = true)
    public ServiceResponse get(Long companyId) {
        ServiceResponse response = new ServiceResponse();
        try {
            CompanyDetails company = customerOf(companyId);
            Optional<CustomerBpProfile> profile = profileRepository.findByCompany_CompanyId(companyId);
            putProfile(response, company, profile.orElse(null));
            return ok(response, "Customer master data");
        } catch (InvalidDataException e) {
            return serviceControllerUtils.prepareMobileResponseInvalidData(response, e.getMessage());
        } catch (Exception e) {
            return failed(response, "read the customer", e);
        }
    }

    private void putProfile(ServiceResponse response, CompanyDetails company, CustomerBpProfile profile) {
        Map<String, Object> customer = new LinkedHashMap<>();
        customer.put("companyId", company.getCompanyId());
        customer.put("companyName", company.getCompanyName());
        customer.put("gstinNumber", company.getGstinNumber());
        customer.put("panNumber", company.getPanNumber());
        response.addData("customer", customer);

        Map<String, String> general = profile == null ? null : fromJson(profile.getGeneralDataJson());
        response.addData("generalSaved", general != null);
        response.addData("general", general != null ? general : generalFromRegistration(company));

        List<Map<String, String>> companyCodes = new ArrayList<>();
        List<Map<String, String>> salesAreas = new ArrayList<>();
        if (profile != null) {
            for (CustomerCompanyCodeData cc : companyCodeRepository.findByProfile_CustomerBpProfileIdOrderByCompanyCodeAsc(profile.getCustomerBpProfileId())) {
                Map<String, String> m = new LinkedHashMap<>();
                m.put("_id", String.valueOf(cc.getCustomerCompanyCodeDataId()));
                m.put("BUKRS", cc.getCompanyCode());
                m.putAll(fromJsonOrEmpty(cc.getDataJson()));
                companyCodes.add(m);
            }
            for (CustomerSalesAreaData sa : salesAreaRepository
                    .findByProfile_CustomerBpProfileIdOrderBySalesOrgAscDistributionChannelAscDivisionAsc(profile.getCustomerBpProfileId())) {
                salesAreas.add(salesAreaToMap(sa));
            }
        }
        response.addData("companyCodes", companyCodes);
        response.addData("salesAreas", salesAreas);
        response.addData("suggested", suggestedFromFinancialTerms(company));
    }

    private Map<String, String> salesAreaToMap(CustomerSalesAreaData sa) {
        Map<String, String> m = new LinkedHashMap<>();
        m.put("_id", String.valueOf(sa.getCustomerSalesAreaDataId()));
        m.put("_groupsFromRules", sa.getGroupsFromRules() == null ? "" : sa.getGroupsFromRules());
        putIfSet(m, "VKORG", sa.getSalesOrg());
        putIfSet(m, "VTWEG", sa.getDistributionChannel());
        putIfSet(m, "SPART", sa.getDivision());
        putIfSet(m, "BZIRK", sa.getSalesDistrict());
        putIfSet(m, "KDGRP", sa.getCustomerGroup());
        putIfSet(m, "VKBUR", sa.getSalesOffice());
        putIfSet(m, "VKGRP", sa.getSalesGroup());
        putIfSet(m, "KVGR1", sa.getCustomerGroup1());
        putIfSet(m, "KVGR2", sa.getCustomerGroup2());
        putIfSet(m, "KVGR3", sa.getCustomerGroup3());
        putIfSet(m, "KVGR4", sa.getCustomerGroup4());
        putIfSet(m, "KVGR5", sa.getCustomerGroup5());
        m.putAll(fromJsonOrEmpty(sa.getDataJson()));
        return m;
    }

    private void putIfSet(Map<String, String> m, String key, String value) {
        if (value != null && !value.isEmpty()) {
            m.put(key, value);
        }
    }

    /** Before general data is saved for the first time, what the customer's registration already says. */
    private Map<String, String> generalFromRegistration(CompanyDetails company) {
        Map<String, String> m = new LinkedHashMap<>();
        putIfSet(m, "TYPE", "2");
        putIfSet(m, "NAME_ORG1", clip(company.getCompanyName(), 40));
        if (company.getLegalTradeName() != null && !company.getLegalTradeName().equals(company.getCompanyName())) {
            putIfSet(m, "NAME_ORG2", clip(company.getLegalTradeName(), 40));
        }
        putIfSet(m, "STREET", clip(company.getRegisteredAddress(), 60));
        putIfSet(m, "TAXNUM_IN3", clip(company.getGstinNumber(), 20));
        putIfSet(m, "J_1IPANNO", clip(company.getPanNumber(), 40));
        UserDetail user = company.getUser();
        if (user != null) {
            putIfSet(m, "SMTP_ADDR", clip(user.getEmail(), 241));
            putIfSet(m, "TEL_NUMBER", clip(user.getPhoneNumber(), 30));
        }
        return m;
    }

    /** Values the customer's financial terms already hold, offered when a company code or sales area is added. */
    private Map<String, Map<String, String>> suggestedFromFinancialTerms(CompanyDetails company) {
        Map<String, String> companyCode = new LinkedHashMap<>();
        Map<String, String> salesArea = new LinkedHashMap<>();
        List<FinancialTermsCustomer> terms = financialTermsCustomerRepository.findByCompany_CompanyIdAndIsActive(company.getCompanyId(), true);
        if (!terms.isEmpty()) {
            FinancialTermsCustomer t = terms.get(0);
            putIfSet(companyCode, "AKONT", clip(t.getReconciliationAccount(), 10));
            putIfSet(companyCode, "ZTERM", clip(t.getTermsOfPayment(), 4));
            putIfSet(salesArea, "ZTERM", clip(t.getTermsOfPayment(), 4));
            putIfSet(salesArea, "INCO1", clip(t.getDeliveryTerms(), 3));
            putIfSet(salesArea, "INCO2", clip(t.getDeliveryLocation(), 28));
            putIfSet(salesArea, "WAERS", clip(t.getOrderCurrency(), 5));
        }
        Map<String, Map<String, String>> out = new LinkedHashMap<>();
        out.put("companyCode", companyCode);
        out.put("salesArea", salesArea);
        return out;
    }

    // ------------------------------------------------------------------ save

    @Transactional
    public ServiceResponse saveGeneral(Long companyId, Map<String, String> data) {
        ServiceResponse response = new ServiceResponse();
        try {
            CompanyDetails company = customerOf(companyId);
            Map<String, String> clean = checked(BpFieldCatalog.GENERAL, data, null);
            CustomerBpProfile profile = profileFor(company);
            profile.setGeneralDataJson(toJson(clean));
            profile.setSapCustomerNumber(clean.get("KUNNR"));
            profile.setModifiedBy(currentEmail());
            profileRepository.save(profile);
            putProfile(response, company, profile);
            return ok(response, "General data saved");
        } catch (InvalidDataException e) {
            return serviceControllerUtils.prepareMobileResponseInvalidData(response, e.getMessage());
        } catch (Exception e) {
            return failed(response, "save the general data", e);
        }
    }

    @Transactional
    public ServiceResponse saveCompanyCode(Long companyId, Map<String, String> data) {
        ServiceResponse response = new ServiceResponse();
        try {
            CompanyDetails company = customerOf(companyId);
            Map<String, String> clean = checked(BpFieldCatalog.COMPANY_CODE, data, null);
            String code = clean.remove("BUKRS");
            if (code == null) {
                throw new InvalidDataException("Choose the company code.");
            }
            CustomerBpProfile profile = profileRepository.save(touch(profileFor(company)));
            CustomerCompanyCodeData row = companyCodeRepository
                    .findByProfile_CustomerBpProfileIdAndCompanyCode(profile.getCustomerBpProfileId(), code)
                    .orElseGet(CustomerCompanyCodeData::new);
            row.setProfile(profile);
            row.setCompanyCode(code);
            row.setDataJson(toJson(clean));
            companyCodeRepository.save(row);
            putProfile(response, company, profile);
            return ok(response, "Company code " + code + " saved");
        } catch (InvalidDataException e) {
            return serviceControllerUtils.prepareMobileResponseInvalidData(response, e.getMessage());
        } catch (Exception e) {
            return failed(response, "save the company code data", e);
        }
    }

    @Transactional
    public ServiceResponse saveSalesArea(Long companyId, Map<String, String> data) {
        ServiceResponse response = new ServiceResponse();
        try {
            CompanyDetails company = customerOf(companyId);
            String area = salesAreaKey(data);
            Map<String, String> clean = checked(BpFieldCatalog.SALES_AREA, data, area);
            CustomerBpProfile profile = profileRepository.save(touch(profileFor(company)));

            // Customer groups 1 to 5 the user left blank are filled from the portal's rules, when a rule decides them.
            List<String> fromRules = new ArrayList<>();
            Map<String, String> proposed = customerGroupRuleService.propose(company, fromJsonOrEmpty(profile.getGeneralDataJson()), clean);
            for (String g : GROUP_FIELDS) {
                String value = proposed == null ? null : proposed.get(g);
                if (!clean.containsKey(g) && value != null && !value.trim().isEmpty()) {
                    clean.put(g, value.trim().toUpperCase(Locale.ROOT));
                    fromRules.add(g);
                }
            }
            if (!fromRules.isEmpty()) {
                clean = checked(BpFieldCatalog.SALES_AREA, clean, area);        // a proposed value is checked like a typed one
            }

            CustomerSalesAreaData row = salesAreaRepository
                    .findByProfile_CustomerBpProfileIdAndSalesOrgAndDistributionChannelAndDivision(
                            profile.getCustomerBpProfileId(), clean.get("VKORG"), clean.get("VTWEG"), clean.get("SPART"))
                    .orElseGet(CustomerSalesAreaData::new);
            row.setProfile(profile);
            row.setSalesOrg(clean.get("VKORG"));
            row.setDistributionChannel(clean.get("VTWEG"));
            row.setDivision(clean.get("SPART"));
            row.setSalesDistrict(clean.get("BZIRK"));
            row.setCustomerGroup(clean.get("KDGRP"));
            row.setSalesOffice(clean.get("VKBUR"));
            row.setSalesGroup(clean.get("VKGRP"));
            row.setCustomerGroup1(clean.get("KVGR1"));
            row.setCustomerGroup2(clean.get("KVGR2"));
            row.setCustomerGroup3(clean.get("KVGR3"));
            row.setCustomerGroup4(clean.get("KVGR4"));
            row.setCustomerGroup5(clean.get("KVGR5"));
            row.setGroupsFromRules(String.join(",", fromRules));
            Map<String, String> rest = new LinkedHashMap<>(clean);
            rest.keySet().removeAll(SALES_AREA_COLUMNS);
            row.setDataJson(toJson(rest));
            salesAreaRepository.save(row);
            putProfile(response, company, profile);
            return ok(response, "Sales area " + area + " saved");
        } catch (InvalidDataException e) {
            return serviceControllerUtils.prepareMobileResponseInvalidData(response, e.getMessage());
        } catch (Exception e) {
            return failed(response, "save the sales area data", e);
        }
    }

    public ServiceResponse proposeGroups(Long companyId, Map<String, String> data) {
        ServiceResponse response = new ServiceResponse();
        try {
            CompanyDetails company = customerOf(companyId);
            CustomerBpProfile existing = profileRepository.findByCompany_CompanyId(companyId).orElse(null);
            Map<String, String> general = fromJsonOrEmpty(existing == null ? null : existing.getGeneralDataJson());
            Map<String, String> proposed = customerGroupRuleService.propose(company, general, trimmed(data));
            response.addData("proposed", proposed == null ? new LinkedHashMap<String, String>() : proposed);
            response.addData("rulesAvailable", customerGroupRuleService.hasRules());
            return ok(response, customerGroupRuleService.hasRules() ? "Proposed customer groups"
                    : "No rules for customer groups 1 to 5 are set up in the portal yet");
        } catch (InvalidDataException e) {
            return serviceControllerUtils.prepareMobileResponseInvalidData(response, e.getMessage());
        } catch (Exception e) {
            return failed(response, "work out the customer groups", e);
        }
    }

    @Transactional
    public ServiceResponse deleteCompanyCode(Long companyId, Long id) {
        ServiceResponse response = new ServiceResponse();
        try {
            CompanyDetails company = customerOf(companyId);
            CustomerCompanyCodeData row = companyCodeRepository.findById(id).orElse(null);
            if (row == null || !row.getProfile().getCompany().getCompanyId().equals(companyId)) {
                throw new InvalidDataException("That company code is not on this customer. Reload the page.");
            }
            CustomerBpProfile profile = row.getProfile();
            companyCodeRepository.delete(row);
            companyCodeRepository.flush();
            putProfile(response, company, profile);
            return ok(response, "Company code removed from the customer");
        } catch (InvalidDataException e) {
            return serviceControllerUtils.prepareMobileResponseInvalidData(response, e.getMessage());
        } catch (Exception e) {
            return failed(response, "remove the company code", e);
        }
    }

    @Transactional
    public ServiceResponse deleteSalesArea(Long companyId, Long id) {
        ServiceResponse response = new ServiceResponse();
        try {
            CompanyDetails company = customerOf(companyId);
            CustomerSalesAreaData row = salesAreaRepository.findById(id).orElse(null);
            if (row == null || !row.getProfile().getCompany().getCompanyId().equals(companyId)) {
                throw new InvalidDataException("That sales area is not on this customer. Reload the page.");
            }
            CustomerBpProfile profile = row.getProfile();
            salesAreaRepository.delete(row);
            salesAreaRepository.flush();
            putProfile(response, company, profile);
            return ok(response, "Sales area removed from the customer");
        } catch (InvalidDataException e) {
            return serviceControllerUtils.prepareMobileResponseInvalidData(response, e.getMessage());
        } catch (Exception e) {
            return failed(response, "remove the sales area", e);
        }
    }

    // ------------------------------------------------------------------ checks

    /** The customer with this id, if it is a customer of the signed-in user's tenant. */
    private CompanyDetails customerOf(Long companyId) {
        Long adminId = currentUserService.getOwningSuperAdminId();
        CompanyDetails company = companyId == null ? null : companyDetailsRepository.findById(companyId).orElse(null);
        if (company == null || company.getSuperAdmin() == null || !adminId.equals(company.getSuperAdmin().getSuperAdminId())
                || !CUSTOMER.equals(company.getAuthKey())) {
            throw new InvalidDataException("That customer does not exist. Reload the customer list.");
        }
        return company;
    }

    private CustomerBpProfile profileFor(CompanyDetails company) {
        return profileRepository.findByCompany_CompanyId(company.getCompanyId()).orElseGet(() -> {
            CustomerBpProfile p = new CustomerBpProfile();
            p.setCompany(company);
            p.setSuperAdminId(company.getSuperAdmin().getSuperAdminId());
            return p;
        });
    }

    private CustomerBpProfile touch(CustomerBpProfile profile) {
        profile.setModifiedBy(currentEmail());
        return profile;
    }

    private String salesAreaKey(Map<String, String> data) {
        Map<String, String> t = trimmed(data);
        String org = t.get("VKORG");
        String channel = t.get("VTWEG");
        String division = t.get("SPART");
        if (org == null || channel == null || division == null) {
            throw new InvalidDataException("Choose the sales area: sales organization, distribution channel and division.");
        }
        String key = org + "/" + channel + "/" + division;
        Long adminId = currentUserService.getOwningSuperAdminId();
        List<Map<String, Object>> areas = sapLookupService.activeSalesAreas(adminId);
        if (!areas.isEmpty()) {
            boolean found = false;
            for (Map<String, Object> a : areas) {
                if (org.equals(a.get("salesOrg")) && channel.equals(a.get("distributionChannel")) && division.equals(a.get("division"))) {
                    found = true;
                    break;
                }
            }
            if (!found) {
                throw new InvalidDataException("Sales area " + key + " is not one of the sales areas loaded from SAP.");
            }
        }
        return key;
    }

    /** Upper-cased, trimmed copy without blank values and without the screen's own "_" keys. */
    private Map<String, String> trimmed(Map<String, String> data) {
        Map<String, String> out = new LinkedHashMap<>();
        if (data != null) {
            for (Map.Entry<String, String> e : data.entrySet()) {
                String v = e.getValue() == null ? "" : e.getValue().trim();
                if (e.getKey() != null && !e.getKey().startsWith("_") && !v.isEmpty()) {
                    out.put(e.getKey().trim().toUpperCase(Locale.ROOT), v);
                }
            }
        }
        return out;
    }

    /**
     * Checks a section's values and returns them ready to store: only fields of the catalog, within
     * their length, in the right form, and for a field with an SAP check table a value of that table.
     *
     * @param salesArea "VKORG/VTWEG/SPART" when the section is SALES_AREA, to check the sales office assignment
     */
    private Map<String, String> checked(String section, Map<String, String> data, String salesArea) {
        Map<String, String> in = trimmed(data);
        Map<String, List<Map<String, Object>>> lookups = sapLookupService.activeLookups(currentUserService.getOwningSuperAdminId());
        Map<String, String> out = new LinkedHashMap<>();
        List<String> problems = new ArrayList<>();
        for (Map.Entry<String, String> e : in.entrySet()) {
            FieldDef f = BpFieldCatalog.find(section, e.getKey());
            if (f == null) {
                problems.add(e.getKey() + " is not a field of this section");
                continue;
            }
            String v = e.getValue();
            switch (f.type()) {
                case "flag":
                    if (v.equalsIgnoreCase("X") || v.equalsIgnoreCase("true")) {
                        out.put(f.key(), "X");
                    } else if (!v.equalsIgnoreCase("false")) {
                        problems.add(f.label() + " is a yes/no field");
                    }
                    continue;
                case "number":
                    try {
                        if (new java.math.BigDecimal(v).signum() < 0) {
                            problems.add(f.label() + " cannot be negative");
                        }
                    } catch (NumberFormatException ex) {
                        problems.add(f.label() + " must be a number");
                    }
                    break;
                case "date":
                    try {
                        LocalDate.parse(v);
                    } catch (Exception ex) {
                        problems.add(f.label() + " must be a date (YYYY-MM-DD)");
                    }
                    break;
                case "select":
                    v = v.toUpperCase(Locale.ROOT);
                    if (!Arrays.asList(f.options().split("\\|")).stream().anyMatch(optionStartsWith(v))) {
                        problems.add(f.label() + ": " + v + " is not one of its options");
                    }
                    break;
                case "lookup":
                    v = v.toUpperCase(Locale.ROOT);
                    String problem = lookupProblem(f, v, in, salesArea, lookups);
                    if (problem != null) {
                        problems.add(problem);
                    }
                    break;
                default:
                    break;
            }
            if (v.length() > f.maxLength()) {
                problems.add(f.label() + " can have at most " + f.maxLength() + " characters");
            }
            out.put(f.key(), v);
        }
        if (!problems.isEmpty()) {
            throw new InvalidDataException(String.join(". ", problems) + ".");
        }
        return out;
    }

    private java.util.function.Predicate<String> optionStartsWith(String code) {
        return option -> option.startsWith(code + "=");
    }

    /** Null when the value is allowed; otherwise what is wrong with it. */
    private String lookupProblem(FieldDef f, String value, Map<String, String> section, String salesArea,
                                 Map<String, List<Map<String, Object>>> lookups) {
        List<Map<String, Object>> values = lookups.get(f.lookup());
        if (values == null || values.isEmpty()) {
            return null;                    // this SAP table has not been uploaded: the value is taken as typed
        }
        List<String> parents = new ArrayList<>();
        for (Map<String, Object> row : values) {
            if (value.equals(row.get("code"))) {
                parents.add(String.valueOf(row.get("parentCode")));
            }
        }
        if (parents.isEmpty()) {
            return f.label() + ": " + value + " is not in the values loaded from SAP";
        }
        LookupType type = BpFieldCatalog.LOOKUP_TYPES.get(f.lookup());
        if (type == null || !type.hasParent() || parents.contains("")) {
            return null;                    // valid everywhere
        }
        String parent = BpFieldCatalog.PARENT_SALES_AREA.equals(type.parentField()) ? salesArea : section.get(type.parentField());
        if (parent == null || parent.isEmpty()) {
            return null;                    // nothing to check the assignment against
        }
        if (!parents.contains(parent.toUpperCase(Locale.ROOT))) {
            if (BpFieldCatalog.PARENT_SALES_AREA.equals(type.parentField())) {
                return f.label() + " " + value + " is not assigned to sales area " + parent + " in SAP";
            }
            FieldDef parentDef = BpFieldCatalog.find(f.section(), type.parentField());
            return f.label() + " " + value + " does not belong to " + (parentDef == null ? type.parentField() : parentDef.label().toLowerCase(Locale.ROOT))
                    + " " + parent + " in SAP";
        }
        return null;
    }

    // ------------------------------------------------------------------ small helpers

    private String clip(String s, int max) {
        if (s == null) {
            return null;
        }
        String t = s.trim();
        return t.length() > max ? t.substring(0, max) : t;
    }

    private String currentEmail() {
        Authentication a = SecurityContextHolder.getContext().getAuthentication();
        return a == null ? null : a.getName();
    }

    private String toJson(Map<String, String> map) throws com.fasterxml.jackson.core.JsonProcessingException {
        return objectMapper.writeValueAsString(map);
    }

    /** Null when nothing has been stored yet. */
    private Map<String, String> fromJson(String json) {
        if (json == null || json.isEmpty()) {
            return null;
        }
        try {
            return objectMapper.readValue(json, MAP_TYPE);
        } catch (Exception e) {
            logger.error("Stored customer master data could not be read", e);
            return new LinkedHashMap<>();
        }
    }

    private Map<String, String> fromJsonOrEmpty(String json) {
        Map<String, String> m = fromJson(json);
        return m == null ? new LinkedHashMap<>() : m;
    }

    private ServiceResponse ok(ServiceResponse response, String message) {
        return serviceControllerUtils.prepareMobileResponseSuccessStatus(response, AppConstants.SUCCESSCODE, message);
    }

    private ServiceResponse failed(ServiceResponse response, String what, Exception e) {
        logger.error("Customer master: could not " + what, e);
        return serviceControllerUtils.prepareMobileResponseErrorStatus(response, AppConstants.ERRORCODE, "Could not " + what + ": " + e.getMessage());
    }
}
