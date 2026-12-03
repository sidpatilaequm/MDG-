package com.example.multimedia.file_upload_api.util;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The SAP business partner fields of a customer that the portal holds, and the SAP check tables
 * their values come from.
 *
 * This is the single place that says which fields exist. Each field is optional. To add a field
 * (a custom Z field of your SAP, say) add one line to FIELDS; to add a check table add one line to
 * LOOKUP_TYPES. No database change is needed: values are kept by SAP field name.
 *
 * Sections: GENERAL (BUT000, ADRC, KNA1, KNBK, KNVK), COMPANY_CODE (KNB1, KNB5) and
 * SALES_AREA (KNVV, KNVI, KNVP). 248 fields, 45 check tables.
 */
public final class BpFieldCatalog {

    public static final String GENERAL = "GENERAL";
    public static final String COMPANY_CODE = "COMPANY_CODE";
    public static final String SALES_AREA = "SALES_AREA";

    /** Parent of a sales office: the sales area it is assigned to, written VKORG/VTWEG/SPART. */
    public static final String PARENT_SALES_AREA = "@SALES_AREA";

    /**
     * @param parentHelp  what the Parent column of the Excel sheet means; blank when the table has no parent
     * @param parentField the field of the same section whose value must match the parent, or PARENT_SALES_AREA
     */
    public record LookupType(String key, String label, String sapTable, String parentHelp, String parentField) {
        public boolean hasParent() {
            return !parentField.isEmpty();
        }
    }

    /**
     * @param type    text | number | date | flag (checkbox, stored as X) | select (fixed options) | lookup (SAP check table)
     * @param lookup  key of LOOKUP_TYPES when type is lookup
     * @param options for select: CODE=Label pairs separated by |
     */
    public record FieldDef(String section, String group, String sapTable, String key, String label, String type,
                           String lookup, int maxLength, String options) {
    }

    public static final Map<String, LookupType> LOOKUP_TYPES;
    public static final List<FieldDef> FIELDS;

    private static void lt(Map<String, LookupType> m, String key, String label, String table, String parentHelp, String parentField) {
        m.put(key, new LookupType(key, label, table, parentHelp, parentField));
    }

    private static FieldDef fd(String section, String group, String table, String key, String label, String type,
                               String lookup, int maxLength, String options) {
        return new FieldDef(section, group, table, key, label, type, lookup, maxLength, options);
    }

    static {
        Map<String, LookupType> m = new LinkedHashMap<>();
        lt(m, "SALES_DISTRICT", "Sales district", "T171", "", "");
        lt(m, "CUSTOMER_GROUP", "Customer group", "T151", "", "");
        lt(m, "SALES_OFFICE", "Sales office", "TVBUR / TVKBZ", "Sales area the office is assigned to, written VKORG/VTWEG/SPART (TVKBZ). Blank = every sales area.", "@SALES_AREA");
        lt(m, "SALES_GROUP", "Sales group", "TVKGR / TVBVK", "Sales office the group is assigned to (TVBVK). Blank = every sales office.", "VKBUR");
        lt(m, "CUSTOMER_GROUP_1", "Customer group 1", "TVV1", "", "");
        lt(m, "CUSTOMER_GROUP_2", "Customer group 2", "TVV2", "", "");
        lt(m, "CUSTOMER_GROUP_3", "Customer group 3", "TVV3", "", "");
        lt(m, "CUSTOMER_GROUP_4", "Customer group 4", "TVV4", "", "");
        lt(m, "CUSTOMER_GROUP_5", "Customer group 5", "TVV5", "", "");
        lt(m, "BP_GROUPING", "Business partner grouping", "TB001", "", "");
        lt(m, "ACCOUNT_GROUP", "Customer account group", "T077D", "", "");
        lt(m, "TITLE", "Form of address", "TSAD3", "", "");
        lt(m, "LEGAL_FORM", "Legal form", "TB019", "", "");
        lt(m, "COUNTRY", "Country", "T005", "", "");
        lt(m, "REGION", "Region", "T005S", "Country the region belongs to.", "COUNTRY");
        lt(m, "LANGUAGE", "Language", "T002", "", "");
        lt(m, "TRANSPORT_ZONE", "Transportation zone", "TZONE", "Country of the zone.", "COUNTRY");
        lt(m, "INDUSTRY", "Industry", "T016", "", "");
        lt(m, "CUSTOMER_CLASS", "Customer classification", "TKUKL", "", "");
        lt(m, "ORDER_BLOCK", "Order block", "TVAST", "", "");
        lt(m, "DELIVERY_BLOCK", "Delivery block", "TVLS", "", "");
        lt(m, "BILLING_BLOCK", "Billing block", "TVFS", "", "");
        lt(m, "COMPANY_CODE", "Company code", "T001", "", "");
        lt(m, "RECON_ACCOUNT", "Reconciliation account", "SKB1", "", "");
        lt(m, "SORT_KEY", "Sort key", "TZUN", "", "");
        lt(m, "PLANNING_GROUP", "Planning group", "T035", "", "");
        lt(m, "PAYMENT_TERMS", "Terms of payment", "T052", "", "");
        lt(m, "TOLERANCE_GROUP", "Tolerance group", "T043G", "", "");
        lt(m, "PAYMENT_BLOCK", "Payment block", "T008", "", "");
        lt(m, "HOUSE_BANK", "House bank", "T012", "", "");
        lt(m, "ACCOUNTING_CLERK", "Accounting clerk", "T001S", "", "");
        lt(m, "DUNNING_PROCEDURE", "Dunning procedure", "T047A", "", "");
        lt(m, "CURRENCY", "Currency", "TCURC", "", "");
        lt(m, "PRICE_GROUP", "Price group", "T188", "", "");
        lt(m, "PRICING_PROCEDURE", "Customer pricing procedure", "TVKD", "", "");
        lt(m, "PRICE_LIST", "Price list type", "T189", "", "");
        lt(m, "STATS_GROUP", "Customer statistics group", "TVSD", "", "");
        lt(m, "EXCHANGE_RATE_TYPE", "Exchange rate type", "TCURV", "", "");
        lt(m, "CREDIT_CONTROL_AREA", "Credit control area", "T014", "", "");
        lt(m, "DELIVERY_PRIORITY", "Delivery priority", "TPRIO", "", "");
        lt(m, "SHIPPING_CONDITION", "Shipping conditions", "TVSB", "", "");
        lt(m, "PLANT", "Delivering plant", "T001W", "", "");
        lt(m, "INCOTERMS", "Incoterms", "TINC", "", "");
        lt(m, "ACCT_ASSIGNMENT_GROUP", "Account assignment group", "TVKT", "", "");
        lt(m, "TAX_CLASSIFICATION", "Tax classification", "TSKD", "", "");
        LOOKUP_TYPES = Collections.unmodifiableMap(m);

        FIELDS = List.of(
                fd("GENERAL", "Identification", "KNA1", "KUNNR", "Customer number in SAP", "text", "", 10, ""),
                fd("GENERAL", "Identification", "BUT000", "BU_GROUP", "Business partner grouping", "lookup", "BP_GROUPING", 4, ""),
                fd("GENERAL", "Identification", "KNA1", "KTOKD", "Customer account group", "lookup", "ACCOUNT_GROUP", 4, ""),
                fd("GENERAL", "Identification", "BUT000", "TYPE", "Business partner category", "select", "", 1, "1=Person|2=Organization|3=Group"),
                fd("GENERAL", "Identification", "BUT000", "TITLE", "Form of address", "lookup", "TITLE", 4, ""),
                fd("GENERAL", "Identification", "BUT000", "NAME_ORG1", "Name 1", "text", "", 40, ""),
                fd("GENERAL", "Identification", "BUT000", "NAME_ORG2", "Name 2", "text", "", 40, ""),
                fd("GENERAL", "Identification", "BUT000", "NAME_ORG3", "Name 3", "text", "", 40, ""),
                fd("GENERAL", "Identification", "BUT000", "NAME_ORG4", "Name 4", "text", "", 40, ""),
                fd("GENERAL", "Identification", "BUT000", "BU_SORT1", "Search term 1", "text", "", 20, ""),
                fd("GENERAL", "Identification", "BUT000", "BU_SORT2", "Search term 2", "text", "", 20, ""),
                fd("GENERAL", "Identification", "BUT000", "BPEXT", "External business partner number", "text", "", 20, ""),
                fd("GENERAL", "Identification", "BUT000", "LEGAL_ENTY", "Legal form", "lookup", "LEGAL_FORM", 2, ""),
                fd("GENERAL", "Identification", "BUT000", "FOUND_DAT", "Date founded", "date", "", 10, ""),
                fd("GENERAL", "Identification", "BUT000", "LIQUID_DAT", "Liquidation date", "date", "", 10, ""),
                fd("GENERAL", "Address", "ADRC", "NAME_CO", "c/o name", "text", "", 40, ""),
                fd("GENERAL", "Address", "ADRC", "STREET", "Street", "text", "", 60, ""),
                fd("GENERAL", "Address", "ADRC", "HOUSE_NUM1", "House number", "text", "", 10, ""),
                fd("GENERAL", "Address", "ADRC", "STR_SUPPL1", "Street 2", "text", "", 40, ""),
                fd("GENERAL", "Address", "ADRC", "STR_SUPPL2", "Street 3", "text", "", 40, ""),
                fd("GENERAL", "Address", "ADRC", "STR_SUPPL3", "Street 4", "text", "", 40, ""),
                fd("GENERAL", "Address", "ADRC", "LOCATION", "Street 5", "text", "", 40, ""),
                fd("GENERAL", "Address", "ADRC", "BUILDING", "Building", "text", "", 20, ""),
                fd("GENERAL", "Address", "ADRC", "FLOOR", "Floor", "text", "", 10, ""),
                fd("GENERAL", "Address", "ADRC", "ROOMNUMBER", "Room", "text", "", 10, ""),
                fd("GENERAL", "Address", "ADRC", "CITY2", "District", "text", "", 40, ""),
                fd("GENERAL", "Address", "ADRC", "POST_CODE1", "Postal code", "text", "", 10, ""),
                fd("GENERAL", "Address", "ADRC", "CITY1", "City", "text", "", 40, ""),
                fd("GENERAL", "Address", "ADRC", "COUNTRY", "Country", "lookup", "COUNTRY", 3, ""),
                fd("GENERAL", "Address", "ADRC", "REGION", "Region (state)", "lookup", "REGION", 3, ""),
                fd("GENERAL", "Address", "ADRC", "PO_BOX", "PO box", "text", "", 10, ""),
                fd("GENERAL", "Address", "ADRC", "POST_CODE2", "PO box postal code", "text", "", 10, ""),
                fd("GENERAL", "Address", "ADRC", "POST_CODE3", "Company postal code", "text", "", 10, ""),
                fd("GENERAL", "Address", "ADRC", "TRANSPZONE", "Transportation zone", "lookup", "TRANSPORT_ZONE", 10, ""),
                fd("GENERAL", "Address", "ADRC", "LANGU", "Language", "lookup", "LANGUAGE", 2, ""),
                fd("GENERAL", "Address", "ADRC", "TIME_ZONE", "Time zone", "text", "", 6, ""),
                fd("GENERAL", "Address", "ADRC", "TAXJURCODE", "Tax jurisdiction", "text", "", 15, ""),
                fd("GENERAL", "Communication", "ADR2", "TEL_NUMBER", "Telephone", "text", "", 30, ""),
                fd("GENERAL", "Communication", "ADR2", "TEL_EXTENS", "Telephone extension", "text", "", 10, ""),
                fd("GENERAL", "Communication", "ADR2", "MOB_NUMBER", "Mobile phone", "text", "", 30, ""),
                fd("GENERAL", "Communication", "ADR3", "FAX_NUMBER", "Fax", "text", "", 30, ""),
                fd("GENERAL", "Communication", "ADR3", "FAX_EXTENS", "Fax extension", "text", "", 10, ""),
                fd("GENERAL", "Communication", "ADR6", "SMTP_ADDR", "E-mail", "text", "", 241, ""),
                fd("GENERAL", "Communication", "ADR12", "URI_ADDR", "Website", "text", "", 132, ""),
                fd("GENERAL", "Communication", "ADRC", "DEFLT_COMM", "Standard communication method", "select", "", 3, "TEL=Telephone|INT=E-mail|FAX=Fax|LET=Post"),
                fd("GENERAL", "Communication", "ADRC", "REMARK", "Address notes", "text", "", 50, ""),
                fd("GENERAL", "Tax and identification numbers", "DFKKBPTAXNUM", "TAXNUM_IN3", "GSTIN (tax number category IN3)", "text", "", 20, ""),
                fd("GENERAL", "Tax and identification numbers", "KNA1", "J_1IPANNO", "PAN", "text", "", 40, ""),
                fd("GENERAL", "Tax and identification numbers", "KNA1", "STCD1", "Tax number 1", "text", "", 16, ""),
                fd("GENERAL", "Tax and identification numbers", "KNA1", "STCD2", "Tax number 2", "text", "", 11, ""),
                fd("GENERAL", "Tax and identification numbers", "KNA1", "STCD3", "Tax number 3", "text", "", 18, ""),
                fd("GENERAL", "Tax and identification numbers", "KNA1", "STCD4", "Tax number 4", "text", "", 18, ""),
                fd("GENERAL", "Tax and identification numbers", "KNA1", "STCD5", "Tax number 5", "text", "", 60, ""),
                fd("GENERAL", "Tax and identification numbers", "KNA1", "STCEG", "VAT registration number", "text", "", 20, ""),
                fd("GENERAL", "Tax and identification numbers", "KNA1", "STCDT", "Tax number type", "text", "", 2, ""),
                fd("GENERAL", "Tax and identification numbers", "KNA1", "FITYP", "Tax type", "text", "", 2, ""),
                fd("GENERAL", "Tax and identification numbers", "KNA1", "STKZU", "Liable for VAT", "flag", "", 1, ""),
                fd("GENERAL", "Tax and identification numbers", "KNA1", "STKZN", "Natural person", "flag", "", 1, ""),
                fd("GENERAL", "Tax and identification numbers", "KNA1", "FISKN", "Fiscal address account", "text", "", 10, ""),
                fd("GENERAL", "Tax and identification numbers", "KNA1", "COUNC", "County code", "text", "", 3, ""),
                fd("GENERAL", "Tax and identification numbers", "KNA1", "CITYC", "City code", "text", "", 4, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KUKLA", "Customer classification", "lookup", "CUSTOMER_CLASS", 2, ""),
                fd("GENERAL", "Control and classification", "KNA1", "BRSCH", "Industry", "lookup", "INDUSTRY", 4, ""),
                fd("GENERAL", "Control and classification", "KNA1", "BRAN1", "Industry code 1", "text", "", 10, ""),
                fd("GENERAL", "Control and classification", "KNA1", "BRAN2", "Industry code 2", "text", "", 10, ""),
                fd("GENERAL", "Control and classification", "KNA1", "BRAN3", "Industry code 3", "text", "", 10, ""),
                fd("GENERAL", "Control and classification", "KNA1", "BRAN4", "Industry code 4", "text", "", 10, ""),
                fd("GENERAL", "Control and classification", "KNA1", "BRAN5", "Industry code 5", "text", "", 10, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KATR1", "Attribute 1", "text", "", 2, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KATR2", "Attribute 2", "text", "", 2, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KATR3", "Attribute 3", "text", "", 2, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KATR4", "Attribute 4", "text", "", 2, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KATR5", "Attribute 5", "text", "", 2, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KATR6", "Attribute 6", "text", "", 3, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KATR7", "Attribute 7", "text", "", 3, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KATR8", "Attribute 8", "text", "", 3, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KATR9", "Attribute 9", "text", "", 3, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KATR10", "Attribute 10", "text", "", 3, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KDKG1", "Condition group 1", "text", "", 2, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KDKG2", "Condition group 2", "text", "", 2, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KDKG3", "Condition group 3", "text", "", 2, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KDKG4", "Condition group 4", "text", "", 2, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KDKG5", "Condition group 5", "text", "", 2, ""),
                fd("GENERAL", "Control and classification", "KNA1", "NIELS", "Nielsen indicator", "text", "", 2, ""),
                fd("GENERAL", "Control and classification", "KNA1", "RPMKR", "Regional market", "text", "", 5, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KONZS", "Corporate group key", "text", "", 10, ""),
                fd("GENERAL", "Control and classification", "KNA1", "VBUND", "Trading partner (company id)", "text", "", 6, ""),
                fd("GENERAL", "Control and classification", "KNA1", "LIFNR", "Vendor number of the same partner", "text", "", 10, ""),
                fd("GENERAL", "Control and classification", "KNA1", "LOCCO", "Location code", "text", "", 10, ""),
                fd("GENERAL", "Control and classification", "KNA1", "BAHNS", "Train station", "text", "", 25, ""),
                fd("GENERAL", "Control and classification", "KNA1", "BAHNE", "Express train station", "text", "", 25, ""),
                fd("GENERAL", "Control and classification", "KNA1", "BBBNR", "International location number 1", "text", "", 7, ""),
                fd("GENERAL", "Control and classification", "KNA1", "BBSNR", "International location number 2", "text", "", 5, ""),
                fd("GENERAL", "Control and classification", "KNA1", "BUBKZ", "Location number check digit", "text", "", 1, ""),
                fd("GENERAL", "Control and classification", "KNA1", "UMSA1", "Annual sales", "number", "", 18, ""),
                fd("GENERAL", "Control and classification", "KNA1", "UWAER", "Currency of annual sales", "lookup", "CURRENCY", 5, ""),
                fd("GENERAL", "Control and classification", "KNA1", "UMJAH", "Year of annual sales", "text", "", 4, ""),
                fd("GENERAL", "Control and classification", "KNA1", "JMZAH", "Number of employees", "number", "", 18, ""),
                fd("GENERAL", "Control and classification", "KNA1", "JMJAH", "Year of employee count", "text", "", 4, ""),
                fd("GENERAL", "Control and classification", "KNA1", "GFORM", "Legal status", "text", "", 2, ""),
                fd("GENERAL", "Control and classification", "KNA1", "CIVVE", "Mainly non-military use", "flag", "", 1, ""),
                fd("GENERAL", "Control and classification", "KNA1", "MILVE", "Mainly military use", "flag", "", 1, ""),
                fd("GENERAL", "Control and classification", "KNA1", "KNRZA", "Alternative payer", "text", "", 10, ""),
                fd("GENERAL", "Control and classification", "KNA1", "XZEMP", "Payer may be changed in the document", "flag", "", 1, ""),
                fd("GENERAL", "Control and classification", "KNA1", "XCPDK", "One-time account", "flag", "", 1, ""),
                fd("GENERAL", "Control and classification", "KNA1", "DTAMS", "Data medium exchange: report key", "text", "", 1, ""),
                fd("GENERAL", "Control and classification", "KNA1", "DTAWS", "Data medium exchange: instruction key", "text", "", 2, ""),
                fd("GENERAL", "Central blocks", "KNA1", "AUFSD", "Order block, all sales areas", "lookup", "ORDER_BLOCK", 2, ""),
                fd("GENERAL", "Central blocks", "KNA1", "LIFSD", "Delivery block, all sales areas", "lookup", "DELIVERY_BLOCK", 2, ""),
                fd("GENERAL", "Central blocks", "KNA1", "FAKSD", "Billing block, all sales areas", "lookup", "BILLING_BLOCK", 2, ""),
                fd("GENERAL", "Central blocks", "KNA1", "CASSD", "Sales support block, all sales areas", "text", "", 2, ""),
                fd("GENERAL", "Central blocks", "KNA1", "SPERR", "Posting block, all company codes", "flag", "", 1, ""),
                fd("GENERAL", "Central blocks", "KNA1", "LOEVM", "Deletion flag, all areas", "flag", "", 1, ""),
                fd("GENERAL", "Central blocks", "KNA1", "NODEL", "Deletion block", "flag", "", 1, ""),
                fd("GENERAL", "Bank details", "KNBK", "BANKS", "Bank country", "lookup", "COUNTRY", 3, ""),
                fd("GENERAL", "Bank details", "KNBK", "BANKL", "Bank key (IFSC)", "text", "", 15, ""),
                fd("GENERAL", "Bank details", "KNBK", "BANKN", "Bank account number", "text", "", 18, ""),
                fd("GENERAL", "Bank details", "KNBK", "BKONT", "Bank control key", "text", "", 2, ""),
                fd("GENERAL", "Bank details", "KNBK", "BVTYP", "Partner bank type", "text", "", 4, ""),
                fd("GENERAL", "Bank details", "KNBK", "KOINH", "Account holder", "text", "", 60, ""),
                fd("GENERAL", "Bank details", "KNBK", "BKREF", "Bank reference", "text", "", 20, ""),
                fd("GENERAL", "Bank details", "TIBAN", "IBAN", "IBAN", "text", "", 34, ""),
                fd("GENERAL", "Contact person", "KNVK", "NAMEV", "First name", "text", "", 35, ""),
                fd("GENERAL", "Contact person", "KNVK", "KNVK_NAME1", "Last name", "text", "", 35, ""),
                fd("GENERAL", "Contact person", "KNVK", "ABTNR", "Department", "text", "", 4, ""),
                fd("GENERAL", "Contact person", "KNVK", "PAFKT", "Function", "text", "", 2, ""),
                fd("GENERAL", "Contact person", "KNVK", "KNVK_TELF1", "Telephone", "text", "", 16, ""),
                fd("GENERAL", "Contact person", "KNVK", "KNVK_SMTP", "E-mail", "text", "", 241, ""),
                fd("COMPANY_CODE", "Account management", "KNB1", "BUKRS", "Company code", "lookup", "COMPANY_CODE", 4, ""),
                fd("COMPANY_CODE", "Account management", "KNB1", "AKONT", "Reconciliation account", "lookup", "RECON_ACCOUNT", 10, ""),
                fd("COMPANY_CODE", "Account management", "KNB1", "ZUAWA", "Sort key", "lookup", "SORT_KEY", 3, ""),
                fd("COMPANY_CODE", "Account management", "KNB1", "KNRZE", "Head office account", "text", "", 10, ""),
                fd("COMPANY_CODE", "Account management", "KNB1", "BEGRU", "Authorization group", "text", "", 4, ""),
                fd("COMPANY_CODE", "Account management", "KNB1", "FDGRV", "Planning group", "lookup", "PLANNING_GROUP", 10, ""),
                fd("COMPANY_CODE", "Account management", "KNB1", "FRGRP", "Release group", "text", "", 4, ""),
                fd("COMPANY_CODE", "Account management", "KNB1", "WBRSL", "Value adjustment key", "text", "", 2, ""),
                fd("COMPANY_CODE", "Account management", "KNB1", "VZSKZ", "Interest indicator", "text", "", 2, ""),
                fd("COMPANY_CODE", "Account management", "KNB1", "ZINRT", "Interest cycle (months)", "text", "", 2, ""),
                fd("COMPANY_CODE", "Account management", "KNB1", "ZINDT", "Last interest key date", "date", "", 10, ""),
                fd("COMPANY_CODE", "Account management", "KNB1", "DATLZ", "Last interest run", "date", "", 10, ""),
                fd("COMPANY_CODE", "Account management", "KNB1", "ALTKN", "Previous account number", "text", "", 10, ""),
                fd("COMPANY_CODE", "Account management", "KNB1", "PERNR", "Personnel number", "text", "", 8, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "ZTERM", "Terms of payment", "lookup", "PAYMENT_TERMS", 4, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "TOGRU", "Tolerance group", "lookup", "TOLERANCE_GROUP", 4, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "WEBTR", "Bill of exchange limit", "number", "", 18, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "XZVER", "Record payment history", "flag", "", 1, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "ZWELS", "Payment methods", "text", "", 10, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "ZAHLS", "Payment block", "lookup", "PAYMENT_BLOCK", 1, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "KNRZB", "Alternative payer", "text", "", 10, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "HBKID", "House bank", "lookup", "HOUSE_BANK", 5, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "ZGRUP", "Grouping key for payments", "text", "", 2, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "XEDIP", "Payment advice by EDI", "flag", "", 1, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "XPORE", "Pay every item separately", "flag", "", 1, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "XVERR", "Clearing with vendor", "flag", "", 1, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "LOCKB", "Lockbox", "text", "", 7, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "REMIT", "Next payee", "text", "", 10, ""),
                fd("COMPANY_CODE", "Payment transactions", "KNB1", "UZAWE", "Payment method supplement", "text", "", 2, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB5", "MAHNA", "Dunning procedure", "lookup", "DUNNING_PROCEDURE", 4, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB5", "MANSP", "Dunning block", "text", "", 1, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB5", "KNRMA", "Dunning recipient", "text", "", 10, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB5", "MADAT", "Last dunned on", "date", "", 10, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB5", "MAHNS", "Dunning level", "text", "", 1, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB5", "KNB5_BUSAB", "Dunning clerk", "text", "", 2, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB1", "BUSAB", "Accounting clerk", "lookup", "ACCOUNTING_CLERK", 2, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB1", "EIKTO", "Our account number at the customer", "text", "", 12, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB1", "ZSABE", "Clerk at the customer", "text", "", 15, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB1", "TLFNS", "Clerk's telephone", "text", "", 30, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB1", "TLFXS", "Clerk's fax", "text", "", 31, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB1", "INTAD", "Clerk's e-mail", "text", "", 130, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB1", "KVERM", "Account memo", "text", "", 30, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB1", "XAUSZ", "Bank statement indicator", "text", "", 1, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB1", "PERKZ", "Collective invoice variant", "text", "", 1, ""),
                fd("COMPANY_CODE", "Correspondence and dunning", "KNB1", "XDEZV", "Decentralized processing", "flag", "", 1, ""),
                fd("COMPANY_CODE", "Insurance and withholding tax", "KNB1", "VRBKZ", "Export credit insurance institution", "text", "", 2, ""),
                fd("COMPANY_CODE", "Insurance and withholding tax", "KNB1", "VLIBB", "Amount insured", "number", "", 18, ""),
                fd("COMPANY_CODE", "Insurance and withholding tax", "KNB1", "VRSNR", "Insurance number", "text", "", 10, ""),
                fd("COMPANY_CODE", "Insurance and withholding tax", "KNB1", "VRSZL", "Insurance lead months", "number", "", 18, ""),
                fd("COMPANY_CODE", "Insurance and withholding tax", "KNB1", "VRSPR", "Deductible percentage", "number", "", 18, ""),
                fd("COMPANY_CODE", "Insurance and withholding tax", "KNB1", "VERDT", "Insurance valid to", "date", "", 10, ""),
                fd("COMPANY_CODE", "Insurance and withholding tax", "KNB1", "QLAND", "Withholding tax country", "lookup", "COUNTRY", 3, ""),
                fd("COMPANY_CODE", "Blocks", "KNB1", "SPERR", "Posting block for this company code", "flag", "", 1, ""),
                fd("COMPANY_CODE", "Blocks", "KNB1", "LOEVM", "Deletion flag for this company code", "flag", "", 1, ""),
                fd("COMPANY_CODE", "Blocks", "KNB1", "NODEL", "Deletion block for this company code", "flag", "", 1, ""),
                fd("SALES_AREA", "Sales area", "KNVV", "VKORG", "Sales organization", "text", "", 4, ""),
                fd("SALES_AREA", "Sales area", "KNVV", "VTWEG", "Distribution channel", "text", "", 2, ""),
                fd("SALES_AREA", "Sales area", "KNVV", "SPART", "Division", "text", "", 2, ""),
                fd("SALES_AREA", "Additional data", "KNVV", "BZIRK", "Sales district", "lookup", "SALES_DISTRICT", 6, ""),
                fd("SALES_AREA", "Additional data", "KNVV", "KDGRP", "Customer group", "lookup", "CUSTOMER_GROUP", 2, ""),
                fd("SALES_AREA", "Additional data", "KNVV", "VKBUR", "Sales office", "lookup", "SALES_OFFICE", 4, ""),
                fd("SALES_AREA", "Additional data", "KNVV", "VKGRP", "Sales group", "lookup", "SALES_GROUP", 3, ""),
                fd("SALES_AREA", "Additional data", "KNVV", "KVGR1", "Customer group 1", "lookup", "CUSTOMER_GROUP_1", 3, ""),
                fd("SALES_AREA", "Additional data", "KNVV", "KVGR2", "Customer group 2", "lookup", "CUSTOMER_GROUP_2", 3, ""),
                fd("SALES_AREA", "Additional data", "KNVV", "KVGR3", "Customer group 3", "lookup", "CUSTOMER_GROUP_3", 3, ""),
                fd("SALES_AREA", "Additional data", "KNVV", "KVGR4", "Customer group 4", "lookup", "CUSTOMER_GROUP_4", 3, ""),
                fd("SALES_AREA", "Additional data", "KNVV", "KVGR5", "Customer group 5", "lookup", "CUSTOMER_GROUP_5", 3, ""),
                fd("SALES_AREA", "Orders", "KNVV", "WAERS", "Currency", "lookup", "CURRENCY", 5, ""),
                fd("SALES_AREA", "Orders", "KNVV", "KONDA", "Price group", "lookup", "PRICE_GROUP", 2, ""),
                fd("SALES_AREA", "Orders", "KNVV", "KALKS", "Customer pricing procedure", "lookup", "PRICING_PROCEDURE", 2, ""),
                fd("SALES_AREA", "Orders", "KNVV", "PLTYP", "Price list type", "lookup", "PRICE_LIST", 2, ""),
                fd("SALES_AREA", "Orders", "KNVV", "VERSG", "Customer statistics group", "lookup", "STATS_GROUP", 1, ""),
                fd("SALES_AREA", "Orders", "KNVV", "KURST", "Exchange rate type", "lookup", "EXCHANGE_RATE_TYPE", 4, ""),
                fd("SALES_AREA", "Orders", "KNVV", "AWAHR", "Order probability (percent)", "number", "", 18, ""),
                fd("SALES_AREA", "Orders", "KNVV", "EIKTO", "Our account number at the customer", "text", "", 12, ""),
                fd("SALES_AREA", "Orders", "KNVV", "KLABC", "ABC classification", "text", "", 2, ""),
                fd("SALES_AREA", "Orders", "KNVV", "BEGRU", "Authorization group", "text", "", 4, ""),
                fd("SALES_AREA", "Orders", "KNVV", "VSORT", "Item proposal", "text", "", 10, ""),
                fd("SALES_AREA", "Orders", "KNVV", "KKBER", "Credit control area", "lookup", "CREDIT_CONTROL_AREA", 4, ""),
                fd("SALES_AREA", "Orders", "KNVV", "KABSS", "Payment guarantee procedure", "text", "", 4, ""),
                fd("SALES_AREA", "Orders", "KNVV", "MEGRU", "Unit of measure group", "text", "", 4, ""),
                fd("SALES_AREA", "Orders", "KNVV", "RDOFF", "Switch off rounding", "flag", "", 1, ""),
                fd("SALES_AREA", "Orders", "KNVV", "AGREL", "Relevant for settlement management", "flag", "", 1, ""),
                fd("SALES_AREA", "Shipping", "KNVV", "LPRIO", "Delivery priority", "lookup", "DELIVERY_PRIORITY", 2, ""),
                fd("SALES_AREA", "Shipping", "KNVV", "VSBED", "Shipping conditions", "lookup", "SHIPPING_CONDITION", 2, ""),
                fd("SALES_AREA", "Shipping", "KNVV", "VWERK", "Delivering plant", "lookup", "PLANT", 4, ""),
                fd("SALES_AREA", "Shipping", "KNVV", "KZAZU", "Order combination", "flag", "", 1, ""),
                fd("SALES_AREA", "Shipping", "KNVV", "AUTLF", "Complete delivery required", "flag", "", 1, ""),
                fd("SALES_AREA", "Shipping", "KNVV", "KZTLF", "Partial delivery per item", "select", "", 1, "A=One delivery with zero quantity allowed|B=One delivery only|C=Only complete delivery|D=No further delivery"),
                fd("SALES_AREA", "Shipping", "KNVV", "ANTLF", "Maximum number of partial deliveries", "number", "", 18, ""),
                fd("SALES_AREA", "Shipping", "KNVV", "UNTTO", "Underdelivery tolerance (percent)", "number", "", 18, ""),
                fd("SALES_AREA", "Shipping", "KNVV", "UEBTO", "Overdelivery tolerance (percent)", "number", "", 18, ""),
                fd("SALES_AREA", "Shipping", "KNVV", "UEBTK", "Unlimited overdelivery", "flag", "", 1, ""),
                fd("SALES_AREA", "Shipping", "KNVV", "PODKZ", "Relevant for proof of delivery", "flag", "", 1, ""),
                fd("SALES_AREA", "Shipping", "KNVV", "PODTG", "Proof of delivery timeframe (days)", "number", "", 18, ""),
                fd("SALES_AREA", "Shipping", "KNVV", "CHSPL", "Batch split allowed", "flag", "", 1, ""),
                fd("SALES_AREA", "Billing", "KNVV", "PERFK", "Invoicing dates (calendar)", "text", "", 2, ""),
                fd("SALES_AREA", "Billing", "KNVV", "PERRL", "Invoice list dates (calendar)", "text", "", 2, ""),
                fd("SALES_AREA", "Billing", "KNVV", "BOKRE", "Rebate", "flag", "", 1, ""),
                fd("SALES_AREA", "Billing", "KNVV", "PRFRE", "Price determination", "flag", "", 1, ""),
                fd("SALES_AREA", "Billing", "KNVV", "MRNKZ", "Manual invoice maintenance", "flag", "", 1, ""),
                fd("SALES_AREA", "Billing", "KNVV", "INCO1", "Incoterms", "lookup", "INCOTERMS", 3, ""),
                fd("SALES_AREA", "Billing", "KNVV", "INCO2", "Incoterms place", "text", "", 28, ""),
                fd("SALES_AREA", "Billing", "KNVV", "INCOV", "Incoterms version", "text", "", 4, ""),
                fd("SALES_AREA", "Billing", "KNVV", "INCO2_L", "Incoterms location 1", "text", "", 70, ""),
                fd("SALES_AREA", "Billing", "KNVV", "INCO3_L", "Incoterms location 2", "text", "", 70, ""),
                fd("SALES_AREA", "Billing", "KNVV", "ZTERM", "Terms of payment", "lookup", "PAYMENT_TERMS", 4, ""),
                fd("SALES_AREA", "Billing", "KNVV", "KTGRD", "Account assignment group", "lookup", "ACCT_ASSIGNMENT_GROUP", 2, ""),
                fd("SALES_AREA", "Tax classification", "KNVI", "ALAND", "Tax country", "lookup", "COUNTRY", 3, ""),
                fd("SALES_AREA", "Tax classification", "KNVI", "TATYP", "Tax category", "text", "", 4, ""),
                fd("SALES_AREA", "Tax classification", "KNVI", "TAXKD", "Tax classification", "lookup", "TAX_CLASSIFICATION", 1, ""),
                fd("SALES_AREA", "Partner functions", "KNVP", "PARVW_AG", "Sold-to party", "text", "", 10, ""),
                fd("SALES_AREA", "Partner functions", "KNVP", "PARVW_RE", "Bill-to party", "text", "", 10, ""),
                fd("SALES_AREA", "Partner functions", "KNVP", "PARVW_RG", "Payer", "text", "", 10, ""),
                fd("SALES_AREA", "Partner functions", "KNVP", "PARVW_WE", "Ship-to party", "text", "", 10, ""),
                fd("SALES_AREA", "Partner functions", "KNVP", "PARVW_VE", "Sales employee (personnel number)", "text", "", 8, ""),
                fd("SALES_AREA", "Blocks", "KNVV", "AUFSD", "Order block for this sales area", "lookup", "ORDER_BLOCK", 2, ""),
                fd("SALES_AREA", "Blocks", "KNVV", "LIFSD", "Delivery block for this sales area", "lookup", "DELIVERY_BLOCK", 2, ""),
                fd("SALES_AREA", "Blocks", "KNVV", "FAKSD", "Billing block for this sales area", "lookup", "BILLING_BLOCK", 2, ""),
                fd("SALES_AREA", "Blocks", "KNVV", "LOEVM", "Deletion flag for this sales area", "flag", "", 1, "")
        );
    }

    public static FieldDef find(String section, String key) {
        for (FieldDef f : FIELDS) {
            if (f.section().equals(section) && f.key().equals(key)) {
                return f;
            }
        }
        return null;
    }

    private BpFieldCatalog() {
    }
}
