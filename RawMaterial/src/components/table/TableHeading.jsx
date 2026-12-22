import React from "react";
const TableHeading = ({list}) =>{
    return(
        <>
            <thead className="sticky top-0 z-20 border-b border-ink-200 text-[11px] font-semibold bg-ink-50 text-ink-500 uppercase tracking-wider">
                <tr>
                    {list.map((item, index) => (
                        <th key={index} scope="col" className='px-4 py-3 text-center font-semibold'>
                            {item}
                        </th>
                    ))}
                </tr>
            </thead>
            
        </>
    );
}

export default TableHeading;