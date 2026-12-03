package com.example.multimedia.file_upload_api.repository.customer;

import com.example.multimedia.file_upload_api.entity.customer.CustomerBpProfile;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CustomerBpProfileRepository extends JpaRepository<CustomerBpProfile, Long> {

    Optional<CustomerBpProfile> findByCompany_CompanyId(Long companyId);

    List<CustomerBpProfile> findBySuperAdminId(Long superAdminId);
}
