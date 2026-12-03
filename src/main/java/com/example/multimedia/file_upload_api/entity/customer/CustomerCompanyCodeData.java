package com.example.multimedia.file_upload_api.entity.customer;

import jakarta.persistence.*;
import lombok.Data;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

/** Company code data of a customer (SAP table KNB1), one row per company code. */
@Data
@Entity
@Table(name = "customer_company_code_data",
        uniqueConstraints = @UniqueConstraint(name = "uq_customer_company_code",
                columnNames = {"customer_bp_profile_id", "company_code"}))
public class CustomerCompanyCodeData {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "customer_company_code_data_id")
    private Long customerCompanyCodeDataId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_bp_profile_id", nullable = false)
    private CustomerBpProfile profile;

    @Column(name = "company_code", nullable = false, length = 4)
    private String companyCode;

    /** JSON object of SAP field name to value for the remaining KNB1 fields that were filled. */
    @Column(name = "data_json", columnDefinition = "LONGTEXT")
    private String dataJson;

    @CreationTimestamp
    @Column(name = "created_date", updatable = false)
    private LocalDateTime createdDate;

    @UpdateTimestamp
    @Column(name = "modified_date")
    private LocalDateTime modifiedDate;
}
