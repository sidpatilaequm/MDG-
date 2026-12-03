# Customer master: SAP business partner data

Adds SAP business partner (BP) data to a customer, the SAP check tables behind it, and a screen.
A customer is still a `company_details` row with `authKey = customer`; nothing in the existing
customer, registration or financial-terms code was changed.

## What was added

| Area | Files |
|---|---|
| Tables (created by `ddl-auto=update`) | `entity/customer/`: `SapLookupValue`, `SapSalesArea`, `CustomerBpProfile`, `CustomerCompanyCodeData`, `CustomerSalesAreaData` |
| Field catalog | `util/BpFieldCatalog.java`: 248 BP fields in three sections and 45 SAP check tables |
| SAP tables by Excel | `service/customer/SapLookupService.java`, `controller/customer/SapLookupController.java` |
| Customer master | `service/customer/CustomerMasterService.java`, `controller/customer/CustomerMasterController.java` |
| Customer group 1 to 5 rules | `service/customer/CustomerGroupRuleService.java` (**empty: rules not given yet**) |
| Screen | `src/main/resources/static/customer-master.html`, opened at `/customer-master.html` |
| Security | `config/SecurityConfig.java`: the page is public, its APIs need a sign-in, the upload needs `super_admin` |

## Data model

- **General data**: one per customer (`customer_bp_profile`), SAP tables BUT000, ADRC, KNA1, KNBK, KNVK.
- **Company code data**: one per company code (`customer_company_code_data`), KNB1 and KNB5.
- **Sales area data**: one per sales area (`customer_sales_area_data`), KNVV, KNVI, KNVP.
  The additional data has its own columns: `sales_district` (BZIRK), `customer_group` (KDGRP),
  `sales_office` (VKBUR), `sales_group` (VKGRP), `customer_group_1` to `customer_group_5` (KVGR1 to KVGR5).

Every other field is stored by its SAP field name in a JSON column, and only when it is filled.
All fields are optional; only the keys are needed (BUKRS, or VKORG + VTWEG + SPART).
To add a field (a Z field, say) add one line to `BpFieldCatalog.FIELDS`. No database change is needed.

## SAP tables: Excel upload

`GET /api/sap-lookups/template` gives a workbook with a `ReadMe` sheet, a `SalesAreas` sheet and one sheet
per check table. The four asked for:

| Sheet | SAP table | Parent column |
|---|---|---|
| `SALES_DISTRICT` | T171 | none |
| `CUSTOMER_GROUP` | T151 | none |
| `SALES_OFFICE` | TVBUR, assignments from TVKBZ | sales area, written `VKORG/VTWEG/SPART`; blank = every sales area |
| `SALES_GROUP` | TVKGR, assignments from TVBVK | sales office; blank = every office |
| `CUSTOMER_GROUP_1` to `_5` | TVV1 to TVV5 | none |

`POST /api/sap-lookups/upload` (multipart `file`, super admin only). A sheet with data replaces that table:
new values are added, descriptions updated, values missing from the sheet made inactive (never deleted).
A sheet that is empty or missing is not touched. `GET /api/sap-lookups/summary` shows what is loaded.

## Customer master API

Bodies are JSON objects of SAP field name to value.

| Call | Purpose |
|---|---|
| `GET /api/customer-master/fields` | Fields by section, check tables, their values, sales areas |
| `GET /api/customer-master/customers` | Customers with their BP status |
| `GET /api/customer-master/{companyId}` | General data, company codes, sales areas |
| `POST /api/customer-master/{companyId}/general` | Save general data |
| `POST /api/customer-master/{companyId}/company-code` | Add or change the company code in `BUKRS` |
| `POST /api/customer-master/{companyId}/sales-area` | Add or change the sales area in `VKORG`, `VTWEG`, `SPART` |
| `DELETE .../company-code/{id}`, `DELETE .../sales-area/{id}` | Remove one |
| `POST .../sales-area/propose-groups` | What the rules propose for KVGR1 to KVGR5 (nothing yet) |

Checks on save: a field with a check table takes only a value of that table, once the table is uploaded
(before that, any code is accepted). The sales area must be one of the uploaded sales areas. A sales office
must be assigned to the sales area and a sales group to the sales office, where assignments were uploaded.

Before general data is first saved, it is shown prefilled from the registration (name, address, GSTIN,
PAN, e-mail, phone). A new company code or sales area is prefilled from the customer's financial terms
(reconciliation account, payment terms, incoterms, currency). Nothing is written back to those tables.

## Open points

1. **Customer group 1 to 5 logic is not built.** The rules go into `CustomerGroupRuleService.propose()`;
   saving a sales area already calls it for every group left blank, and so does the screen's button.
2. **Not compiled here.** Maven Central could not be reached from the build environment, so the Java was
   syntax-checked only. Run `mvn -DskipTests compile` first.
3. The catalog holds the standard customer BP fields. Custom fields and check tables of your SAP are added in `BpFieldCatalog`.
4. Nothing is sent to SAP. This stores the data in MDG, ready for an interface.
