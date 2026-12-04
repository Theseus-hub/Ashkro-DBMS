(() => {
    const db = window.ashkroSupabase;

    const DB_FIELDS = [
        "client_id",
        "client_first_name",
        "client_last_name",
        "client_other_names",
        "client_organization",
        "client_type",
        "client_date_added",
        "client_last_modified",
        "client_address",
        "client_country",
        "client_countryCodes",
        "client_contact_details",
        "client_numbers",
        "client_whatsapp",
        "client_emails",
        "client_budget",
        "client_sales_data",
        "client_financials",
        "client_internal_notes"
    ];

    function toDatabaseRow(record) {
        const row = {};

        DB_FIELDS.forEach(field => {
            if (field in record) {
                let value = record[field];

                if (Array.isArray(value)) {
                    value = value.join(" | ");
                }

                row[field] = value === "" ? null : value;
            }
        });

        return row;
    }

    function fromDatabaseRow(row) {
        return {
            ...row,
            client_numbers: row.client_numbers
                ? String(row.client_numbers).split(/\s*\|\s*|\s*;\s*/).filter(Boolean)
                : [],
            client_whatsapp: row.client_whatsapp
                ? String(row.client_whatsapp).split(/\s*\|\s*|\s*;\s*/).filter(Boolean)
                : [],
            client_emails: row.client_emails
                ? String(row.client_emails).split(/\s*[,;|]\s*/).filter(Boolean)
                : []
        };
    }

    async function loadClients() {
        const allRecords = [];
        const batchSize = 500;
        let offset = 0;

        while (true) {
            const { data, error } = await db
                .from("clients")
                .select("*")
                .order("client_id", { ascending: true })
                .range(offset, offset + batchSize - 1);

            if (error) throw error;

            allRecords.push(...(data || []));

            if (!data || data.length < batchSize) {
                break;
            }

            offset += batchSize;
        }

        return allRecords.map(fromDatabaseRow);
    }

    // async function loadClients() {
    //     const { data, error } = await db
    //         .from("clients")
    //         .select("*")
    //         .order("client_id", { ascending: true });
    //
    //     if (error) throw error;
    //
    //     return (data || []).map(fromDatabaseRow);
    // }

    async function saveClient(record, isNew = false) {
        const row = toDatabaseRow(record);

        // Detect temporary IDs even if the new-record flag is missing.
        const temporaryId = String(record.client_id || "")
            .startsWith("__new__");

        if (isNew || record._isNew || temporaryId) {
            // Never send a temporary ID to Supabase.
            delete row.client_id;

            const { data, error } = await db
                .from("clients")
                .insert(row)
                .select()
                .single();

            if (error) throw error;

            return fromDatabaseRow(data);
        }

        const { data, error } = await db
            .from("clients")
            .update(row)
            .eq("client_id", record.client_id)
            .select()
            .single();

        if (error) throw error;

        return fromDatabaseRow(data);
    }

    // async function saveClient(record, isNew = false) {
    //     const row = toDatabaseRow(record);
    //
    //     if (isNew) {
    //         delete row.client_id;
    //
    //         const { data, error } = await db
    //             .from("clients")
    //             .insert(row)
    //             .select()
    //             .single();
    //
    //         if (error) throw error;
    //
    //         return fromDatabaseRow(data);
    //     }
    //
    //     const { data, error } = await db
    //         .from("clients")
    //         .update(row)
    //         .eq("client_id", record.client_id)
    //         .select()
    //         .single();
    //
    //     if (error) throw error;
    //
    //     return fromDatabaseRow(data);
    // }

    async function restoreClient(record) {
        const row = toDatabaseRow(record);

        const { data, error } = await db
            .from("clients")
            .insert(row)
            .select()
            .single();

        if (error) throw error;

        return fromDatabaseRow(data);
    }

    async function deleteClient(clientId) {
        const { error } = await db
            .from("clients")
            .delete()
            .eq("client_id", clientId);

        if (error) throw error;
    }

    async function signIn(email, password) {
        const { data, error } = await db.auth.signInWithPassword({
            email,
            password
        });

        if (error) throw error;
        return data;
    }

    async function signOut() {
        const { error } = await db.auth.signOut();
        if (error) throw error;
    }

    async function getSession() {
        const { data, error } = await db.auth.getSession();
        if (error) throw error;
        return data.session;
    }

    window.AshkroDB = {
        loadClients,
        saveClient,
        restoreClient,
        deleteClient,
        signIn,
        signOut,
        getSession
    };
})();