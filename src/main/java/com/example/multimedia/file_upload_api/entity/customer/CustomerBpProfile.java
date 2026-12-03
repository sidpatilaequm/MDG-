package com.example.multimedia.file_upload_api.entity.customer;

import com.example.multimedia.file_upload_api.entity.CompanyDetails;
import jakarta.persistence.*;
import lombok.Data;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

/**
 * SAP business partner data of a customer (a CompanyDetails row with authKey "customer"): the
 * general data here, plus company code data and sales area data in their own tables.
 *
 * generalDataJson is a JSON object of SAP field name to value, holding only the fields that were
 * filled. Which fields exist is defined in BpFieldCatalog, so a field can be added there without
 * a change to this table.
 */
@Data
@Entity
@Table(name = "customer_bp_profile",
        uniqueConstraints = @UniqueConstraint(name = "uq_customer_bp_company", columnNames = {"company_id"}))
public class CustomerBpProfile {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "customer_bp_profile_id")
    private Long customerBpProfileId;

    @Column(name = "super_admin_id", nullable = false)
    private Long superAdminId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "company_id", nullable = false)
    private CompanyDetails company;

    /** Customer number in SAP (KUNNR), once the customer exists there. */
    @Column(name = "sap_customer_number", length = 10)
    private String sapCustomerNumber;

    @Column(name = "general_data_json", columnDefinition = "LONGTEXT")
    private String generalDataJson;

    @Column(name = "modified_by")
    private String modifiedBy;

    @CreationTimestamp
    @Column(name = "created_date", updatable = false)
    private LocalDateTime createdDate;

    @UpdateTimestamp
    @Column(name = "modified_date")
    private LocalDateTime modifiedDate;
}
