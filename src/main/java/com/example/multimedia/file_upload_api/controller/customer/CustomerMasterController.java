package com.example.multimedia.file_upload_api.controller.customer;

import com.example.multimedia.file_upload_api.dto.ServiceResponse;
import com.example.multimedia.file_upload_api.service.customer.CustomerMasterService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Customer master: the SAP business partner data of a customer.
 * Every body is a JSON object of SAP field name to value, for example
 * {"VKORG":"1000","VTWEG":"10","SPART":"00","BZIRK":"000001","KDGRP":"01","VKBUR":"1010","VKGRP":"101","KVGR1":"A01"}.
 */
@RestController
@RequestMapping("/api/customer-master")
public class CustomerMasterController {

    @Autowired
    private CustomerMasterService customerMasterService;

    /** The fields of the three sections, the SAP check tables behind them and the sales areas. */
    @GetMapping("/fields")
    public ResponseEntity<ServiceResponse> fields() {
        return ResponseEntity.ok(customerMasterService.fields());
    }

    /** Customers of this tenant, with how much business partner data each has. */
    @GetMapping("/customers")
    public ResponseEntity<ServiceResponse> customers() {
        return ResponseEntity.ok(customerMasterService.customers());
    }

    @GetMapping("/{companyId}")
    public ResponseEntity<ServiceResponse> get(@PathVariable Long companyId) {
        return ResponseEntity.ok(customerMasterService.get(companyId));
    }

    @PostMapping("/{companyId}/general")
    public ResponseEntity<ServiceResponse> saveGeneral(@PathVariable Long companyId, @RequestBody Map<String, String> data) {
        return ResponseEntity.ok(customerMasterService.saveGeneral(companyId, data));
    }

    /** Adds the company code named in BUKRS, or changes it if the customer already has it. */
    @PostMapping("/{companyId}/company-code")
    public ResponseEntity<ServiceResponse> saveCompanyCode(@PathVariable Long companyId, @RequestBody Map<String, String> data) {
        return ResponseEntity.ok(customerMasterService.saveCompanyCode(companyId, data));
    }

    @DeleteMapping("/{companyId}/company-code/{id}")
    public ResponseEntity<ServiceResponse> deleteCompanyCode(@PathVariable Long companyId, @PathVariable Long id) {
        return ResponseEntity.ok(customerMasterService.deleteCompanyCode(companyId, id));
    }

    /** Adds the sales area named in VKORG, VTWEG and SPART, or changes it if the customer already has it. */
    @PostMapping("/{companyId}/sales-area")
    public ResponseEntity<ServiceResponse> saveSalesArea(@PathVariable Long companyId, @RequestBody Map<String, String> data) {
        return ResponseEntity.ok(customerMasterService.saveSalesArea(companyId, data));
    }

    @DeleteMapping("/{companyId}/sales-area/{id}")
    public ResponseEntity<ServiceResponse> deleteSalesArea(@PathVariable Long companyId, @PathVariable Long id) {
        return ResponseEntity.ok(customerMasterService.deleteSalesArea(companyId, id));
    }

    /** What the portal's rules propose for customer groups 1 to 5 of the sales area in the body. Saves nothing. */
    @PostMapping("/{companyId}/sales-area/propose-groups")
    public ResponseEntity<ServiceResponse> proposeGroups(@PathVariable Long companyId, @RequestBody Map<String, String> data) {
        return ResponseEntity.ok(customerMasterService.proposeGroups(companyId, data));
    }
}
